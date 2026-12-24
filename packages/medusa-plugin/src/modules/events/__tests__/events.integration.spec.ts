import { randomUUID } from "node:crypto";
import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { EVENTS_MODULE } from "..";
import * as models from "../models";
import type EventsModuleService from "../service";

const MAX_FAILURES = 50;
jest.setTimeout(60_000);

moduleIntegrationTestRunner<EventsModuleService>({
  moduleName: EVENTS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const subjectId = randomUUID();
    const viewed = (eventId?: string) => ({
      name: "product.viewed" as const,
      subjectId,
      properties: { product_id: "prod_1" },
      eventId,
    });
    const endpoint = (over = {}) =>
      service.createWebhookEndpoints({
        url: "https://hooks.example.com",
        event_types: ["product.viewed"] as never,
        purpose: "OPERATIONS",
        secret_encrypted: "encrypted",
        updated_by: "user_1",
        ...over,
      });

    it("lists every record when no limit is given, as an export or an erasure needs", async () => {
      for (let day = 0; day < 40; day++) await service.publish(viewed(), []);
      expect(await service.listEventOutboxes({ subject_id: subjectId })).toHaveLength(40);
    });

    describe("outbox", () => {
      it("writes the event with one delivery per sink and subscribed endpoint", async () => {
        const subscribed = await endpoint();
        await endpoint({ event_types: ["order.placed"] });
        await endpoint({ is_active: false });
        const { eventId } = await service.publish(viewed(), ["dittofeed", "meta"]);
        const deliveries = await service.listEventDeliveries({ event_id: eventId });
        expect(deliveries.map((d) => [d.sink, d.endpoint_id]).sort()).toEqual([
          ["dittofeed", null],
          ["meta", null],
          ["webhook", subscribed.id],
        ]);
      });

      it("writes nothing when a property is not allowed", async () => {
        const event = { ...viewed(), properties: { product_id: "p", email: "a@example.com" } };
        await expect(service.publish(event, ["meta"])).rejects.toThrow("Invalid event");
        expect(await service.listEventOutboxes({})).toHaveLength(0);
      });

      it("writes a repeated event once, even concurrently", async () => {
        const id = randomUUID();
        const results = await Promise.all(
          [1, 2, 3].map(() => service.publish(viewed(id), ["meta"])),
        );
        expect(results.filter((result) => result.created)).toHaveLength(1);
        expect(await service.listEventDeliveries({ event_id: id })).toHaveLength(1);
      });
    });

    describe("deliveries", () => {
      it("gives each due delivery to one worker only", async () => {
        for (let i = 0; i < 6; i++) await service.publish(viewed(), ["meta"]);
        const batches = await Promise.all([1, 2, 3].map(() => service.claimDueDeliveries(4)));
        const ids = batches.flat().map((delivery) => delivery.id);
        expect(ids).toHaveLength(6);
        expect(new Set(ids).size).toBe(6);
        expect(batches.flat()[0].event.name).toBe("product.viewed");
        expect(await service.claimDueDeliveries(10)).toHaveLength(0);
      });

      it("offers a delivery again when its worker stopped", async () => {
        await service.publish(viewed(), ["meta"]);
        expect(await service.claimDueDeliveries(1)).toHaveLength(1);
        const later = new Date(Date.now() + 10 * 60_000);
        expect(await service.claimDueDeliveries(1, later)).toHaveLength(1);
      });

      it("retries a failure and stops after a success", async () => {
        await service.publish(viewed(), ["meta"]);
        const [delivery] = await service.claimDueDeliveries(1);
        const retry = await service.recordDelivery(
          delivery.id,
          {
            status: "RETRY",
            responseCode: 503,
          },
          MAX_FAILURES,
        );
        expect(retry.status).toBe("PENDING");
        await service.recordDelivery(
          delivery.id,
          { status: "SENT", responseCode: 200 },
          MAX_FAILURES,
        );
        const stored = await service.retrieveEventDelivery(delivery.id);
        expect(stored).toMatchObject({ status: "SENT", attempts: 2, next_attempt_at: null });
      });

      it("disables an endpoint once, at its last allowed failure", async () => {
        const { id } = await endpoint({ consecutive_failures: MAX_FAILURES - 1 });
        await service.publish(viewed(), []);
        const [delivery] = await service.claimDueDeliveries(1);
        const first = await service.recordDelivery(delivery.id, { status: "RETRY" }, MAX_FAILURES);
        expect(first.disabledEndpointId).toBe(id);
        const second = await service.recordDelivery(delivery.id, { status: "RETRY" }, MAX_FAILURES);
        expect(second.disabledEndpointId).toBeNull();
        expect((await service.retrieveWebhookEndpoint(id)).is_active).toBe(false);
      });

      it("resets the failure count after a success", async () => {
        const { id } = await endpoint({ consecutive_failures: 7 });
        await service.publish(viewed(), []);
        const [delivery] = await service.claimDueDeliveries(1);
        await service.recordDelivery(
          delivery.id,
          { status: "SENT", responseCode: 204 },
          MAX_FAILURES,
        );
        expect((await service.retrieveWebhookEndpoint(id)).consecutive_failures).toBe(0);
      });
    });

    describe("consent", () => {
      const choose = (subject: string, marketing: boolean, customerId?: string) =>
        service.recordConsent({
          subjectId: subject,
          customerId,
          policyVersion: "1",
          purposes: { ANALYTICS: true, MARKETING: marketing },
        });

      it("denies without a choice and follows the latest one", async () => {
        const id = randomUUID();
        expect(await service.allows({ subjectId: id }, "MARKETING", 182)).toBe(false);
        await choose(id, true);
        expect(await service.allows({ subjectId: id }, "MARKETING", 182)).toBe(true);
        await choose(id, false);
        expect(await service.allows({ subjectId: id }, "MARKETING", 182)).toBe(false);
      });

      it("never lets another device override this visitor's refusal", async () => {
        const [phone, laptop] = [randomUUID(), randomUUID()];
        await choose(phone, true, "cus_1");
        expect(
          await service.allows({ subjectId: laptop, customerId: "cus_1" }, "MARKETING", 182),
        ).toBe(true);
        await choose(laptop, false);
        expect(
          await service.allows({ subjectId: laptop, customerId: "cus_1" }, "MARKETING", 182),
        ).toBe(false);
      });
    });

    describe("webhook inbox", () => {
      it("processes simultaneous repeats once", async () => {
        const work = jest.fn(async () => undefined);
        const ran = await Promise.all(
          [1, 2, 3].map(() => service.processWebhookOnce("stripe", "evt_1", work)),
        );
        expect(work).toHaveBeenCalledTimes(1);
        expect(ran.filter(Boolean)).toHaveLength(1);
      });

      it("runs again when the first processing failed", async () => {
        const failing = jest.fn(async () => {
          throw new Error("temporary");
        });
        await expect(service.processWebhookOnce("stripe", "evt_2", failing)).rejects.toThrow();
        const work = jest.fn(async () => undefined);
        expect(await service.processWebhookOnce("stripe", "evt_2", work)).toBe(true);
      });

      it("keeps the ids of two sources apart", async () => {
        const work = jest.fn(async () => undefined);
        await service.processWebhookOnce("stripe", "same", work);
        await service.processWebhookOnce("paypal", "same", work);
        expect(work).toHaveBeenCalledTimes(2);
      });
    });
  },
});
