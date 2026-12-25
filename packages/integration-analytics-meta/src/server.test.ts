// @vitest-environment node
import type { OutboundEvent, StoreConfig } from "@modulerjs/config";
import { describe, expect, it, vi } from "vitest";
import { meta } from "./index.js";
import { MetaSink } from "./server.js";

const event: OutboundEvent = {
  eventId: "7f3c1a52-6f0b-4f43-9f57-1a2b3c4d5e6f",
  name: "order.placed",
  schemaVersion: 1,
  occurredAt: new Date("2026-01-05T10:00:00Z"),
  subjectId: "subject-1",
  customerId: null,
  properties: { value: 50, currency: "eur", items: [{ product_id: "p1", quantity: 2 }] },
};
const contacts = {
  resolve: async () => ({ email: " Shopper@Example.com", phone: "+33 6 12 34 56 78" }),
};

/** Send an event to a Meta that accepts it, and return the address and the body it receives. */
async function send(over: Partial<OutboundEvent> = {}, settings: object = {}, status = 200) {
  const http = vi.fn<typeof fetch>(async () => new Response("{}", { status }));
  const config = {
    identity: { domain: "store.example.com" },
    integrations: [
      {
        family: "analytics",
        name: "meta",
        settings: meta.settings.parse({ pixelId: "1", ...settings }),
      },
    ],
  } as unknown as StoreConfig;
  const context = { config, env: { META_CAPI_ACCESS_TOKEN: "token" }, contacts };
  const result = await new MetaSink(context, http).send({ ...event, ...over });
  const [url, init] = http.mock.calls[0] ?? [];
  return { result, url: String(url), body: init && JSON.parse(String(init.body)), http };
}

describe("MetaSink", () => {
  it("sends the same event id, with the email and phone hashed as Meta expects", async () => {
    const { url, body } = await send();
    expect(url).toBe("https://graph.facebook.com/v27.0/1/events");
    expect(body.access_token).toBe("token");
    const [data] = body.data;
    expect(data).toMatchObject({
      event_name: "Purchase",
      event_id: event.eventId,
      event_time: 1767607200,
      user_data: { external_id: ["subject-1"] },
      custom_data: {
        value: 50,
        currency: "EUR",
        content_type: "product",
        content_ids: ["p1"],
        contents: [{ id: "p1", quantity: 2 }],
        num_items: 2,
      },
    });
    const sha256 = (text: string) =>
      crypto.subtle
        .digest("SHA-256", new TextEncoder().encode(text))
        .then((hash) => Buffer.from(hash).toString("hex"));
    expect(data.user_data.em).toEqual([await sha256("shopper@example.com")]);
    expect(data.user_data.ph).toEqual([await sha256("33612345678")]);
  });

  it("names the browser of a website event, as Meta requires", async () => {
    expect((await send()).body.data[0].action_source).toBe("other");
    expect((await send({ userAgent: "Browser/1" })).body.data[0]).toMatchObject({
      action_source: "website",
      event_source_url: "https://store.example.com",
      user_data: { client_user_agent: "Browser/1" },
    });
  });

  it("marks the events of a test only", async () => {
    expect((await send()).body).not.toHaveProperty("test_event_code");
    expect((await send({}, { testEventCode: "TEST1" })).body.test_event_code).toBe("TEST1");
  });

  it("never sends an event outside its list, and tries again after a refusal", async () => {
    expect((await send({ name: "order.refunded" })).http).not.toHaveBeenCalled();
    expect((await send({}, {}, 500)).result).toEqual({ status: "RETRY", responseCode: 500 });
  });
});
