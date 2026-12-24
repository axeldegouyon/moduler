import type { StoreConfig } from "@moduler/config";
import { DittofeedClient } from "../../adapters/dittofeed";
import { dittofeedOptions } from "../../runtime";
import { SignedLinks } from "../orders/order-links";
import { type DefaultEmailName, EMAIL_MODELS } from "./default-emails/models";
import { EVENT_PROPERTY, renderEmail } from "./default-emails/render";

export interface DittofeedSetupReport {
  /** The emails that were missing; the store's own versions are never replaced. */
  created: string[];
  /** The campaigns among them, to review and start in Dittofeed. */
  toStart: string[];
}

/**
 * Give the store's Dittofeed what Moduler's events need: the marketing subscription group,
 * the user properties, and a default email and journey for each event. What already exists is
 * kept, so it can run again after an upgrade.
 *
 * @param config The store config.
 * @param env Where secrets are read.
 * @returns What was created.
 * @throws {Error} If the config has no Dittofeed, or its marketing group is not opt-in.
 * @throws {DittofeedError} If Dittofeed refuses a request.
 */
export async function setupDittofeed(
  config: StoreConfig,
  env: Readonly<Record<string, string | undefined>> = process.env,
): Promise<DittofeedSetupReport> {
  const options = dittofeedOptions(config, env);
  if (!options) throw new Error("Set analytics.dittofeed in the store config first");
  const client = new DittofeedClient(options);
  const { marketingGroupId } = options;
  const { storeUrl } = new SignedLinks(config.identity, options.signingSecret);

  await ensureMarketingGroup(client, marketingGroupId);
  await ensureUserProperties(client);

  const known = new Set((await client.list("journeys")).map(({ name }) => name));
  const report: DittofeedSetupReport = { created: [], toStart: [] };
  for (const [name, model] of Object.entries(EMAIL_MODELS)) {
    const title = `moduler.${name}`;
    if (known.has(title)) continue;
    const templateId = await client.save("content/templates", {
      name: title,
      definition: {
        type: "Email",
        emailContentsType: "Code",
        ...renderEmail(name as DefaultEmailName, {
          storeName: config.identity.name,
          storeUrl,
          supportEmail: config.identity.supportEmail,
          locales: config.locales,
          defaultLocale: config.defaultLocale,
        }),
      },
    });
    await client.save("journeys", {
      name: title,
      // Customers wait for the emails about their orders; campaigns are the operator's call.
      status: model.isCampaign ? "NotStarted" : "Running",
      // Without it, a customer would get each email once in their life.
      canRunMultiple: true,
      definition: {
        entryNode: { type: "EventEntryNode", event: model.event, child: "email" },
        exitNode: { type: "ExitNode" },
        nodes: [
          {
            type: "MessageNode",
            id: "email",
            name: title,
            variant: { type: "Email", templateId },
            ...(model.isCampaign && { subscriptionGroupId: marketingGroupId }),
            child: "ExitNode",
          },
        ],
      },
    });
    report.created.push(name);
    if (model.isCampaign) report.toStart.push(name);
  }
  return report;
}

/**
 * Create the subscription group of the marketing emails. Nobody is in it before they agree.
 *
 * @param client The client.
 * @param id The id chosen in the store config.
 * @throws {Error} If a group with this id takes people who did not agree.
 */
async function ensureMarketingGroup(client: DittofeedClient, id: string): Promise<void> {
  const group = (await client.list("subscription-groups")).find((entry) => entry.id === id);
  if (!group) {
    await client.save("subscription-groups", {
      id,
      name: "Marketing emails",
      type: "OptIn",
      channel: "Email",
    });
  } else if (group.type !== "OptIn") {
    throw new Error("analytics.dittofeed.marketingGroupId must be an opt-in subscription group");
  }
}

/**
 * Create the properties the emails read: the event itself, the language, and an email that also
 * reaches people who never agreed to marketing and so have no profile.
 *
 * @param client The client.
 */
async function ensureUserProperties(client: DittofeedClient): Promise<void> {
  const fromEvent = (path: string) =>
    Object.values(EMAIL_MODELS).map(({ event }, index) => ({
      type: "Performed",
      id: `event-${index}`,
      event,
      path,
    }));
  const firstOf = (nodes: { id: string; [field: string]: string }[]) => ({
    type: "Group",
    entry: "first",
    nodes: [{ type: "AnyOf", id: "first", children: nodes.map((node) => node.id) }, ...nodes],
  });
  const eventOrTrait = (path: string) =>
    firstOf([
      ...fromEvent(path).filter(({ event }) => event.startsWith("transactional.")),
      { type: "Trait", id: "trait", path },
    ]);
  const definitions = {
    [EVENT_PROPERTY]: firstOf(fromEvent("$")),
    locale: eventOrTrait("locale"),
    email: eventOrTrait("email"),
  };
  for (const [name, definition] of Object.entries(definitions)) {
    await client.save("user-properties", { name, definition });
  }
}
