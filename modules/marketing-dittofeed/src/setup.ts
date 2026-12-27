import { CAMPAIGN_MODELS, CAMPAIGN_NAMES, type ModuleContext, storeUrl } from "@modulerjs/config";
import type { DittofeedClient } from "./client.ts";
import { EVENT_PROPERTY, renderEmail } from "./render.ts";

/**
 * Create the campaigns that Dittofeed does not have, each with the journey that sends it. None is
 * started: a campaign is the operator's call. What already exists is kept, so it can run again
 * after an upgrade.
 *
 * @param client The client.
 * @param context The store config.
 * @param subscriptionGroupId The group people must be in to receive them.
 * @returns The names of the campaigns that were missing.
 * @throws {DittofeedError} If Dittofeed refuses a request.
 */
export async function createMissingCampaigns(
  client: DittofeedClient,
  { config }: Pick<ModuleContext, "config">,
  subscriptionGroupId: string,
): Promise<string[]> {
  await ensureUserProperties(client);
  const known = new Set((await client.list("journeys")).map(({ name }) => name));
  const created: string[] = [];
  for (const name of CAMPAIGN_NAMES) {
    const title = `moduler.${name}`;
    if (known.has(title)) continue;
    const templateId = await client.save("content/templates", {
      name: title,
      definition: {
        type: "Email",
        emailContentsType: "Code",
        ...renderEmail(name, {
          storeName: config.identity.name,
          storeUrl: storeUrl(config),
          fromAddress: config.emails.fromAddress ?? config.identity.supportEmail,
          supportEmail: config.identity.supportEmail,
          locales: config.locales,
          defaultLocale: config.defaultLocale,
        }),
      },
    });
    await client.save("journeys", {
      name: title,
      status: "NotStarted",
      // Without it, a customer would get each email once in their life.
      canRunMultiple: true,
      definition: {
        entryNode: { type: "EventEntryNode", event: CAMPAIGN_MODELS[name].event, child: "email" },
        exitNode: { type: "ExitNode" },
        nodes: [
          {
            type: "MessageNode",
            id: "email",
            name: title,
            variant: { type: "Email", templateId },
            subscriptionGroupId,
            child: "ExitNode",
          },
        ],
      },
    });
    created.push(name);
  }
  return created;
}

/**
 * Create the properties the emails read: the event that started them, the language and the email.
 *
 * @param client The client.
 */
async function ensureUserProperties(client: DittofeedClient): Promise<void> {
  const events = Object.values(CAMPAIGN_MODELS).map(({ event }, index) => ({
    type: "Performed",
    id: `event-${index}`,
    event,
    path: "$",
  }));
  const definitions = {
    [EVENT_PROPERTY]: {
      type: "Group",
      entry: "first",
      nodes: [{ type: "AnyOf", id: "first", children: events.map(({ id }) => id) }, ...events],
    },
    locale: { type: "Trait", path: "locale" },
    email: { type: "Trait", path: "email" },
  };
  for (const [name, definition] of Object.entries(definitions)) {
    await client.save("user-properties", { name, definition });
  }
}
