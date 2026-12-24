import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { CUSTOMER_ORDERS_MODULE } from "..";
import * as models from "../models";
import type CustomerOrdersModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<CustomerOrdersModuleService>({
  moduleName: CUSTOMER_ORDERS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    describe("withdrawal", () => {
      const ordered = new Map([
        ["item_1", 2],
        ["item_2", 1],
      ]);
      const statement = (quantity: number, orderLineItemId = "item_1") => ({
        orderId: "order_1",
        customerName: "Sample Customer",
        confirmationEmail: "shopper@example.com",
        items: [{ orderLineItemId, quantity }],
      });

      it("accepts a partial withdrawal, then the rest", async () => {
        await service.submitWithdrawal(statement(1), ordered);
        await service.submitWithdrawal(statement(1), ordered);
        await expect(service.submitWithdrawal(statement(1), ordered)).rejects.toThrow("already");
      });

      it("stores a double click once", async () => {
        const results = await Promise.allSettled(
          [1, 2, 3].map(() => service.submitWithdrawal(statement(2), ordered)),
        );
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      });

      it("refuses an item of another order and an empty statement", async () => {
        await expect(service.submitWithdrawal(statement(1, "other"), ordered)).rejects.toThrow();
        await expect(
          service.submitWithdrawal({ ...statement(1), items: [] }, ordered),
        ).rejects.toThrow();
        await expect(service.submitWithdrawal(statement(0), ordered)).rejects.toThrow();
      });
    });

    describe("subscriptions", () => {
      const today = "2026-01-10";
      const now = new Date("2026-01-10T08:00:00Z");
      const retry = { attempts: 3, overDays: 7 };
      const due = { today, noticeDays: 3 };

      const subscribe = () =>
        service.createSubscriptions({
          customer_id: "cus_1",
          variant_id: "variant_1",
          shipping_method_id: "method_1",
          shipping_address_id: "addr_1",
          payment_method_ref: "pm_1",
          quantity: 1,
          interval_days: 30,
          next_renewal_on: today,
          amount: 25,
          currency_code: "eur",
          mandate_text: "I agree to automatic charges",
          mandate_version: "1",
          mandate_at: new Date(),
        });
      const announce = async (daysAgo = 4) => {
        const [id] = await service.openRenewals(today);
        await service.updateSubscriptionRenewals({
          id,
          notified_at: new Date(now.getTime() - daysAgo * 86_400_000),
        });
        return id;
      };

      it("opens one renewal per date, even concurrently", async () => {
        await subscribe();
        await Promise.all([1, 2, 3].map(() => service.openRenewals(today)));
        expect(await service.listSubscriptionRenewals({})).toHaveLength(1);
      });

      it("never charges without a notice, or before the notice period ends", async () => {
        await subscribe();
        await service.openRenewals(today);
        expect(await service.claimDueRenewals(due, now)).toHaveLength(0);
        const [renewal] = await service.listSubscriptionRenewals({});
        await service.updateSubscriptionRenewals({
          id: renewal.id,
          notified_at: new Date(now.getTime() - 86_400_000),
        });
        expect(await service.claimDueRenewals(due, now)).toHaveLength(0);
      });

      it("gives a due renewal to one worker", async () => {
        await subscribe();
        await announce();
        const claims = await Promise.all([1, 2, 3].map(() => service.claimDueRenewals(due, now)));
        expect(claims.flat()).toHaveLength(1);
      });

      it("plans the next renewal once paid, and charges the date only once", async () => {
        const { id } = await subscribe();
        const renewalId = await announce();
        await service.claimDueRenewals(due, now);
        await service.markRenewalPaid(renewalId, "order_1");
        await service.markRenewalPaid(renewalId, "order_1");
        expect((await service.retrieveSubscription(id)).next_renewal_on).toBe("2026-02-09");
        const later = new Date(now.getTime() + 86_400_000);
        expect(await service.claimDueRenewals(due, later)).toHaveLength(0);
      });

      it("retries a failed charge, then pauses the subscription", async () => {
        const { id } = await subscribe();
        const renewalId = await announce();
        const fail = () => service.markRenewalFailed(renewalId, "card_declined", retry, now);
        expect(await fail()).toEqual({ attempts: 1, paused: false });
        expect(await service.claimDueRenewals(due, now)).toHaveLength(0);
        const retryDay = new Date(now.getTime() + 4 * 86_400_000);
        expect(await service.claimDueRenewals(due, retryDay)).toHaveLength(1);
        await fail();
        expect(await fail()).toEqual({ attempts: 3, paused: true });
        expect((await service.retrieveSubscription(id)).status).toBe("PAUSED");
      });

      it("charges nothing after a skip or a cancellation", async () => {
        const { id } = await subscribe();
        await announce();
        expect(await service.skipNextRenewal(id)).toBe("2026-02-09");
        expect(await service.claimDueRenewals(due, now)).toHaveLength(0);

        const other = await subscribe();
        await announce();
        expect(await service.cancelSubscription(other.id)).toBe(true);
        expect(await service.cancelSubscription(other.id)).toBe(false);
        expect(await service.claimDueRenewals(due, now)).toHaveLength(0);
      });

      it("postpones without charging, and needs a new notice", async () => {
        await subscribe();
        const renewalId = await announce();
        expect(await service.postponeRenewal(renewalId, 7)).toBe("2026-01-17");
        await service.openRenewals("2026-01-17");
        const later = new Date("2026-01-17T08:00:00Z");
        expect(
          await service.claimDueRenewals({ today: "2026-01-17", noticeDays: 3 }, later),
        ).toHaveLength(0);
      });
    });
  },
});
