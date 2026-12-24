import { type AdapterContext, storeUrl } from "@moduler/config";
import { type DefaultEmailName, EMAIL_MODELS } from "../../services/notifications/default-emails";
import type { DittofeedClient } from "./client";
import { EVENT_PROPERTY, renderEmail } from "./render";

/** How the journeys of a kind of email start. */
export interface JourneySettings {
  status: "Running" | "NotStarted";
  /** The group people must be in to receive the emails. */
  subscriptionGroupId?: string;
}

/**
 * Create the default emails that Dittofeed does not have, each with the journey that sends it.
 * What already exists is kept, so it can run again after an upgrade.
 *
 * @param client The client.
 * @param context The store config.
 * @param names The emails.
 * @param settings How their journeys start.
 * @returns The names of the emails that were missing.
 * @throws {DittofeedError} If Dittofeed refuses a request.
 */
export async function createMissingEmails(
  client: DittofeedClient,
  { config }: Pick<AdapterContext, "config">,
  names: readonly DefaultEmailName[],
  settings: JourneySettings,
): Promise<string[]> {
  await ensureUserProperties(client);
  const known = new Set((await client.list("journeys")).map(({ name }) => name));
  const created: string[] = [];
  for (const name of names) {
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
          fromAddress: config.email.fromAddress ?? config.identity.supportEmail,
          supportEmail: config.identity.supportEmail,
          locales: config.locales,
          defaultLocale: config.defaultLocale,
        }),
      },
    });
    await client.save("journeys", {
      name: title,
      status: settings.status,
      // Without it, a customer would get each email once in their life.
      canRunMultiple: true,
      definition: {
        entryNode: { type: "EventEntryNode", event: EMAIL_MODELS[name].event, child: "email" },
        exitNode: { type: "ExitNode" },
        nodes: [
          {
            type: "MessageNode",
            id: "email",
            name: title,
            variant: { type: "Email", templateId },
            subscriptionGroupId: settings.subscriptionGroupId,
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
