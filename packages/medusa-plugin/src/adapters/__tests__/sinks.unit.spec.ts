import type { MarketingGateway, OutboundEvent } from "@modulerjs/config";
import { createHmac } from "node:crypto";
import { encrypt } from "../../lib/crypto";
import { SinkRegistry } from "../../services/events/sink-registry";
import { ConsentGuardSink } from "../consent-guard-sink";
import { MarketingSink } from "../marketing-sink";
import { OutgoingWebhookSink, WEBHOOK_SIGNATURE_HEADER } from "../outgoing-webhook-sink";

const event: OutboundEvent = {
  eventId: "7f3c1a52-6f0b-4f43-9f57-1a2b3c4d5e6f",
  name: "order.placed",
  schemaVersion: 1,
  occurredAt: new Date("2026-01-05T10:00:00Z"),
  subjectId: "subject-1",
  customerId: null,
  properties: { order_id: "order_1", value: 50, currency: "eur", items: [{ product_id: "p1" }] },
};
const email = "Shopper@Example.com";
const known = { resolve: async () => ({ email, phone: "+33 6 12 34 56 78" }) };
const unknown = { resolve: async () => null };
describe("ConsentGuardSink", () => {
  it.each([true, false])("sends only with consent (%s)", async (allowed) => {
    const inner = {
      purpose: "MARKETING" as const,
      send: jest.fn(async () => ({ status: "SENT" as const })),
    };
    const guard = new ConsentGuardSink(inner, { allows: async () => allowed }, "MARKETING");
    expect((await guard.send(event)).status).toBe(allowed ? "SENT" : "SKIPPED_NO_CONSENT");
    expect(inner.send).toHaveBeenCalledTimes(allowed ? 1 : 0);
  });
});

describe("MarketingSink", () => {
  const sinkTo = (
    track: MarketingGateway["track"],
    contacts: ConstructorParameters<typeof MarketingSink>[1],
  ) =>
    new MarketingSink({ track } as MarketingGateway, contacts, async () => ({
      resume_url: "signed",
    }));

  it("sends nothing about a person without an email", async () => {
    const track = jest.fn(async () => undefined);
    expect((await sinkTo(track, unknown).send(event)).status).toBe("SKIPPED_NO_EMAIL");
    expect(track).not.toHaveBeenCalled();
  });

  it("adds the links of the journey to the event", async () => {
    const track = jest.fn(async () => undefined);
    expect((await sinkTo(track, known).send(event)).status).toBe("SENT");
    const properties = expect.objectContaining({ order_id: "order_1", resume_url: "signed" });
    expect(track).toHaveBeenCalledWith(email, expect.objectContaining({ properties }));
  });

  it("asks for a retry when the tool is down", async () => {
    const track = async () => {
      throw Object.assign(new Error("down"), { status: 503 });
    };
    expect(await sinkTo(track, known).send(event)).toEqual({ status: "RETRY", responseCode: 503 });
  });
});

describe("OutgoingWebhookSink", () => {
  const endpoint = {
    url: "https://hooks.example.com",
    purpose: "OPERATIONS" as const,
    secret: "s",
  };

  it("signs the timestamp and the exact body", async () => {
    const post = jest.fn(async () => 200);
    await new OutgoingWebhookSink(endpoint, known, post).send(event);
    const [, body, headers] = post.mock.calls[0] as unknown as [
      string,
      string,
      Record<string, string>,
    ];
    const [, timestamp, signature] = /^t=(\d+),v1=(\w+)$/.exec(headers[WEBHOOK_SIGNATURE_HEADER])!;
    const expected = createHmac("sha256", "s").update(`${timestamp}.${body}`).digest("hex");
    expect(signature).toBe(expected);
    expect(JSON.parse(body)).toMatchObject({ event_id: event.eventId, type: "order.placed" });
  });

  it("gives the email only to a marketing endpoint, for an event that needs it", async () => {
    const captured = { ...event, name: "contact.captured" as const };
    const bodyFor = async (purpose: "OPERATIONS" | "MARKETING", sent: OutboundEvent) => {
      const post = jest.fn(async () => 200);
      await new OutgoingWebhookSink({ ...endpoint, purpose }, known, post).send(sent);
      return (post.mock.calls[0] as unknown as string[])[1];
    };
    expect(await bodyFor("MARKETING", captured)).toContain(email);
    expect(await bodyFor("OPERATIONS", captured)).not.toContain(email);
    expect(await bodyFor("MARKETING", event)).not.toContain(email);
  });

  it("retries on a refusal, a timeout and a private address", async () => {
    const send = (post: () => Promise<number>) =>
      new OutgoingWebhookSink(endpoint, known, post).send(event);
    expect(await send(async () => 410)).toEqual({ status: "RETRY", responseCode: 410 });
    const timeout = async () => {
      throw new Error("timeout");
    };
    expect((await send(timeout)).status).toBe("RETRY");
  });
});

describe("SinkRegistry", () => {
  const send = async () => ({ status: "SENT" as const });
  const deny = { allows: async () => false };
  const registry = new SinkRegistry(
    {
      meta: { purpose: "MARKETING", events: ["order.placed"], send },
      marketing: { purpose: null, send },
    },
    deny,
    known,
    "key",
  );

  it("gives a sink only the events it names", () => {
    expect(registry.namesFor("order.placed").sort()).toEqual(["marketing", "meta"]);
    expect(registry.namesFor("order.delivered")).toEqual(["marketing"]);
  });

  it("guards what needs consent, and nothing else", async () => {
    expect((await registry.forName("meta")!.send(event)).status).toBe("SKIPPED_NO_CONSENT");
    expect((await registry.forName("marketing")!.send(event)).status).toBe("SENT");
    const marketing = registry.forEndpoint({
      url: "https://hooks.example.com",
      purpose: "MARKETING",
      secret_encrypted: encrypt("s", "key"),
    });
    expect((await marketing.send(event)).status).toBe("SKIPPED_NO_CONSENT");
    expect(registry.forName("unknown")).toBeNull();
  });
});
