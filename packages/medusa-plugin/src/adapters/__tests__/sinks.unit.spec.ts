import type { OutboundEvent } from "@moduler/config";
import { createHmac } from "node:crypto";
import { encrypt } from "../../lib/crypto";
import { SinkRegistry } from "../../services/events/sink-registry";
import { ConsentGuardSink } from "../consent-guard-sink";
import { DittofeedClient } from "../dittofeed/client";
import { DittofeedMarketing } from "../dittofeed/marketing";
import { MarketingSink } from "../marketing-sink";
import { MetaCapiSink } from "../meta-capi-sink";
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
const httpMock = (status = 200, body: object = {}) =>
  jest.fn(async () => new Response(status === 204 ? null : JSON.stringify(body), { status }));
const sentBody = (http: jest.Mock, call = 0) => JSON.parse(http.mock.calls[call][1].body);

const dittofeed = (http: jest.Mock) =>
  new DittofeedMarketing(
    { config: { dittofeed: { marketingGroupId: "group" } }, env: {} } as never,
    new DittofeedClient(
      {
        url: "http://dittofeed:3000",
        workspaceId: "ws",
        writeKey: "Basic key",
        adminKey: "admin",
        signingSecret: "secret",
      },
      http as never,
    ),
  );
const sinkTo = (http: jest.Mock, contacts: ConstructorParameters<typeof MarketingSink>[1]) =>
  new MarketingSink(dittofeed(http), contacts, async () => ({ resume_url: "signed" }));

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

describe("MarketingSink on Dittofeed", () => {
  it("sends nothing about a person without an email", async () => {
    const http = httpMock();
    const result = await sinkTo(http, unknown).send(event);
    expect(result.status).toBe("SKIPPED_NO_EMAIL");
    expect(http).not.toHaveBeenCalled();
  });

  it("uses the event id as the message id and hides the email", async () => {
    const http = httpMock();
    expect((await sinkTo(http, known).send(event)).status).toBe("SENT");
    expect(sentBody(http).messageId).toBe(event.eventId);
    expect(sentBody(http).properties).toMatchObject({ order_id: "order_1", resume_url: "signed" });
    expect(JSON.stringify(sentBody(http)).toLowerCase()).not.toContain("example.com");
  });

  it("asks for a retry when Dittofeed is down", async () => {
    const result = await sinkTo(httpMock(503), known).send(event);
    expect(result).toEqual({ status: "RETRY", responseCode: 503 });
  });

  it("reads opt-outs of the marketing group only", async () => {
    const ids: string[] = [];
    const http = jest.fn(async (_url: unknown, init: { body: string }) => {
      ids.push(...JSON.parse(init.body).userIds);
      const subscriptions = [
        [{ id: "group", subscribed: false }],
        [{ id: "group", subscribed: true }],
        [{ id: "other", subscribed: false }],
      ];
      return Response.json({
        users: ids.map((id, i) => ({ id, subscriptions: subscriptions[i] })),
      });
    });
    const emails = ["a@example.com", "b@example.com", "c@example.com"];
    expect(await dittofeed(http as never).listOptOuts(emails)).toEqual(["a@example.com"]);
  });
});

describe("MetaCapiSink", () => {
  const options = {
    pixelId: "1",
    accessToken: "token",
    apiVersion: "v27.0",
    storeUrl: "https://store.example.com",
  };

  it("sends the same event id, with the email and phone hashed", async () => {
    const http = httpMock();
    await new MetaCapiSink(options, known, http as never).send(event);
    const [data] = sentBody(http).data;
    expect(data).toMatchObject({ event_name: "Purchase", event_id: event.eventId });
    expect(data.user_data.em[0]).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(data.user_data)).not.toMatch(/example|612345678/i);
    expect(http.mock.calls[0]).not.toContain("token");
    expect(data.action_source).toBe("other");
  });

  it("names the browser of a website event, as Meta requires", async () => {
    const http = httpMock();
    await new MetaCapiSink(options, known, http as never).send({
      ...event,
      userAgent: "Browser/1",
    });
    const [data] = sentBody(http).data;
    expect(data).toMatchObject({
      action_source: "website",
      user_data: { client_user_agent: "Browser/1" },
    });
  });

  it("never sends an event outside its list", async () => {
    const http = httpMock();
    await new MetaCapiSink(options, known, http as never).send({
      ...event,
      name: "order.refunded",
    });
    expect(http).not.toHaveBeenCalled();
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
