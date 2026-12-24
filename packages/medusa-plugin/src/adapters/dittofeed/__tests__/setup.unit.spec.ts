import type { StoreConfig } from "@moduler/config";
import { setupIntegrations } from "../../../integrations";
import {
  CAMPAIGN_NAMES,
  type DefaultEmailName,
  EMAIL_MODELS,
} from "../../../services/notifications/default-emails";
import { renderEmail } from "../render";

const GROUP = "5f0c1d3e-1111-4222-8333-444455556666";
const env = {
  DITTOFEED_WRITE_KEY: "Basic a",
  DITTOFEED_ADMIN_KEY: "b",
  MODULER_SIGNING_SECRET: "c",
};
const sender = {
  storeName: "Sample & Co",
  storeUrl: "https://example.com",
  fromAddress: "store@example.com",
  supportEmail: "help@example.com",
  locales: ["en", "fr"],
  defaultLocale: "en",
};
const config = {
  identity: {
    id: "sample",
    name: "Sample",
    domain: "example.com",
    supportEmail: "help@example.com",
  },
  locales: ["en", "fr"],
  defaultLocale: "en",
  email: { adapterKey: "dittofeed" },
  marketing: { adapterKey: "dittofeed" },
  dittofeed: {
    url: "http://dittofeed:3000",
    workspaceId: "ws",
    marketingGroupId: GROUP,
    writeKeyEnv: "DITTOFEED_WRITE_KEY",
    adminKeyEnv: "DITTOFEED_ADMIN_KEY",
  },
} as unknown as StoreConfig;

/** A Dittofeed that keeps what it is sent. */
function fakeDittofeed(existing: { journeys?: object[]; groups?: object[] } = {}) {
  const saved: { path: string; body: Record<string, unknown> }[] = [];
  jest.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const path = new URL(String(input)).pathname.replace("/api/admin/", "").replace(/\/$/, "");
    if (init?.method === "PUT") {
      saved.push({ path, body: JSON.parse(String(init.body)) });
      return Response.json({ id: `${path}-${saved.length}` });
    }
    if (path === "subscription-groups") return Response.json(existing.groups ?? []);
    return Response.json({ journeys: existing.journeys ?? [] });
  });
  return saved;
}

afterEach(() => jest.restoreAllMocks());

describe("renderEmail", () => {
  it.each(Object.keys(EMAIL_MODELS))("writes %s in every language", (name) => {
    const { subject, body } = renderEmail(name as DefaultEmailName, sender);
    for (const text of [subject, body]) {
      expect(text).toContain('{% when "fr" %}');
      // No placeholder is left, and every Liquid tag is closed.
      expect(text.replace(/\{\{.*?\}\}|\{%.*?%\}/gs, "")).not.toMatch(/[{}]/);
      expect(text.match(/\{% (if|case|for) /g)?.length).toBe(
        text.match(/\{% end(if|case|for) /g)?.length,
      );
    }
  });

  it("escapes what a visitor typed, and links withdrawal from the emails about an order", () => {
    const contact = renderEmail("contact_message", sender);
    expect(contact.body).toContain("{{ e.message | escape | newline_to_br }}");
    expect(contact.replyTo).toBe("{{ user.event.reply_to }}");
    expect(contact.body).toContain("Sample &amp; Co");
    const placed = renderEmail("order_placed", sender);
    expect(placed.body).toContain("Withdraw from contract here");
    expect(placed.body).toContain("Renoncer au contrat ici");
    expect(placed.body).not.toContain("unsubscribe_link");
  });
});

describe("setupIntegrations with Dittofeed", () => {
  it("starts the emails customers wait for, and leaves campaigns to the operator", async () => {
    const saved = fakeDittofeed();
    const report = await setupIntegrations(config, {}, env);
    expect(report.created).toEqual(Object.keys(EMAIL_MODELS));
    expect(report.toStart).toEqual([...CAMPAIGN_NAMES]);
    expect(saved.filter(({ path }) => path === "subscription-groups")).toMatchObject([
      { body: { type: "OptIn", id: GROUP } },
    ]);
    const journeys = saved.filter(({ path }) => path === "journeys").map(({ body }) => body);
    for (const journey of journeys) {
      const name = String(journey.name).replace("moduler.", "");
      const [message] = (journey.definition as { nodes: Record<string, unknown>[] }).nodes;
      const isCampaign = report.toStart.includes(name);
      expect(journey.status).toBe(isCampaign ? "NotStarted" : "Running");
      expect(message.subscriptionGroupId).toBe(isCampaign ? GROUP : undefined);
    }
  });

  it("keeps the emails the store already has", async () => {
    const saved = fakeDittofeed({
      journeys: Object.keys(EMAIL_MODELS).map((name) => ({ id: name, name: `moduler.${name}` })),
      groups: [{ id: GROUP, name: "Offers", type: "OptIn" }],
    });
    expect((await setupIntegrations(config, {}, env)).created).toEqual([]);
    expect(new Set(saved.map(({ path }) => path))).toEqual(new Set(["user-properties"]));
  });

  it("refuses a marketing group that takes people who did not agree", async () => {
    fakeDittofeed({ groups: [{ id: GROUP, name: "Default", type: "OptOut" }] });
    await expect(setupIntegrations(config, {}, env)).rejects.toThrow("opt-in");
  });

  it("prepares only the part of Dittofeed the store uses", async () => {
    const saved = fakeDittofeed();
    const emailsOnly = { ...config, marketing: { adapterKey: "none" } } as StoreConfig;
    const report = await setupIntegrations(emailsOnly, {}, env);
    expect(report.toStart).toEqual([]);
    expect(report.created).toContain("order_placed");
    expect(report.created).not.toContain("cart_abandoned");
    expect(saved.map(({ path }) => path)).not.toContain("subscription-groups");
  });
});
