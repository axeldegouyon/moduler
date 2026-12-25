import {
  CAMPAIGN_NAMES,
  type DefaultEmailName,
  EMAIL_MODELS,
  EMAIL_TEMPLATES,
  type StoreConfig,
} from "@modulerjs/config";
import { afterEach, describe, expect, it, vi } from "vitest";
import { renderEmail } from "./render.js";
import { createDittofeedClient, createMissingEmails, DittofeedMarketing } from "./server.js";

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
const settings = {
  url: "http://dittofeed:3000",
  workspaceId: "ws",
  marketingGroupId: GROUP,
  writeKeyEnv: "DITTOFEED_WRITE_KEY",
  adminKeyEnv: "DITTOFEED_ADMIN_KEY",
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
  email: {},
  integrations: [{ family: "marketing", name: "dittofeed", settings }],
} as unknown as StoreConfig;

/** A Dittofeed that keeps what it is sent. */
function fakeDittofeed(existing: { journeys?: object[]; groups?: object[] } = {}) {
  const saved: { path: string; body: Record<string, unknown> }[] = [];
  vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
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

afterEach(() => vi.restoreAllMocks());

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

/** @returns The journeys that were saved, with the settings of their message. */
const journeysIn = (saved: ReturnType<typeof fakeDittofeed>) =>
  saved
    .filter(({ path }) => path === "journeys")
    .map(({ body }) => ({
      status: body.status,
      group: (body.definition as { nodes: { subscriptionGroupId?: string }[] }).nodes[0]!
        .subscriptionGroupId,
    }));

describe("the setup of Dittofeed", () => {
  const setup = () => new DittofeedMarketing({ config, env }).setup();

  it("leaves campaigns to the operator, for the people who agreed", async () => {
    const saved = fakeDittofeed();
    const report = await setup();
    expect(report.created).toEqual([...CAMPAIGN_NAMES]);
    expect(report.toStart).toEqual([...CAMPAIGN_NAMES]);
    expect(saved.filter(({ path }) => path === "subscription-groups")).toMatchObject([
      { body: { type: "OptIn", id: GROUP } },
    ]);
    for (const journey of journeysIn(saved)) {
      expect(journey).toEqual({ status: "NotStarted", group: GROUP });
    }
  });

  it("starts the emails customers wait for, without any group", async () => {
    const saved = fakeDittofeed();
    const client = createDittofeedClient(settings, env);
    const options = { status: "Running" } as const;
    const created = await createMissingEmails(client, { config }, EMAIL_TEMPLATES, options);
    expect(created).toContain("order_placed");
    for (const journey of journeysIn(saved)) {
      expect(journey).toEqual({ status: "Running", group: undefined });
    }
  });

  it("keeps the emails the store already has", async () => {
    const saved = fakeDittofeed({
      journeys: Object.keys(EMAIL_MODELS).map((name) => ({ id: name, name: `moduler.${name}` })),
      groups: [{ id: GROUP, name: "Offers", type: "OptIn" }],
    });
    expect((await setup()).created).toEqual([]);
    expect(new Set(saved.map(({ path }) => path))).toEqual(new Set(["user-properties"]));
  });

  it("refuses a marketing group that takes people who did not agree", async () => {
    fakeDittofeed({ groups: [{ id: GROUP, name: "Default", type: "OptOut" }] });
    await expect(setup()).rejects.toThrow("opt-in");
  });
});
