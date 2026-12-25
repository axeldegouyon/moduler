import { randomUUID } from "node:crypto";
import {
  type AdapterContext,
  CAMPAIGN_NAMES,
  type MarketingGateway,
  type OutboundEvent,
  type SetupReport,
  settingsOf,
} from "@modulerjs/config";
import { createDittofeedClient, type DittofeedClient } from "./client.js";
import { dittofeedMarketing } from "./index.js";
import { createMissingEmails } from "./setup.js";

const PAGE_SIZE = 100;
/** Requests sent at the same time to check the engagement of contacts. */
const CONCURRENCY = 5;
/** Delivery statuses that show interest in a campaign. */
const ENGAGED = ["DFEmailOpened", "DFEmailClicked"];

/** Marketing through the store's Dittofeed: profiles, consent and campaign journeys. */
export class DittofeedMarketing implements MarketingGateway {
  readonly #groupId: string;

  /** @param context The store config and its secrets. @param client The client. */
  constructor(
    private readonly context: AdapterContext,
    private readonly client: DittofeedClient = createDittofeedClient(
      settingsOf(context.config, dittofeedMarketing),
      context.env,
    ),
  ) {
    this.#groupId = settingsOf(context.config, dittofeedMarketing).marketingGroupId;
  }

  /** @inheritdoc */
  async identify(profile: { email: string; locale: string; optIn?: boolean }): Promise<void> {
    await this.client.publicCall("identify", {
      messageId: randomUUID(),
      userId: this.client.userId(profile.email),
      traits: {
        email: profile.email,
        locale: profile.locale,
        storeId: this.context.config.identity.id,
      },
    });
    if (profile.optIn !== undefined) await this.setSubscription(profile.email, profile.optIn);
  }

  /** @inheritdoc */
  async setSubscription(email: string, subscribed: boolean): Promise<void> {
    await this.client.adminCall("PUT", "subscription-groups/assignments", {
      userUpdates: [
        { userId: this.client.userId(email), changes: { [this.#groupId]: subscribed } },
      ],
    });
  }

  /** @inheritdoc */
  async track(email: string, event: OutboundEvent): Promise<void> {
    await this.client.track(email, {
      id: event.eventId,
      event: event.name,
      occurredAt: event.occurredAt,
      properties: event.properties,
    });
  }

  /** @inheritdoc */
  async listOptOuts(emails: string[]): Promise<string[]> {
    const optedOut: string[] = [];
    for (let start = 0; start < emails.length; start += PAGE_SIZE) {
      const byId = new Map(
        emails.slice(start, start + PAGE_SIZE).map((email) => [this.client.userId(email), email]),
      );
      const response = await this.client.adminCall("POST", "users/", {
        userIds: [...byId.keys()],
        includeSubscriptions: true,
        limit: PAGE_SIZE,
      });
      const { users } = (await response.json()) as {
        users: { id: string; subscriptions?: { id: string; subscribed: boolean }[] }[];
      };
      for (const user of users) {
        const marketing = user.subscriptions?.find(({ id }) => id === this.#groupId);
        const email = byId.get(user.id);
        if (email && marketing && !marketing.subscribed) optedOut.push(email);
      }
    }
    return optedOut;
  }

  /** @inheritdoc */
  async listUnengaged(emails: string[], since: Date): Promise<string[]> {
    const unengaged: string[] = [];
    for (let start = 0; start < emails.length; start += CONCURRENCY) {
      const checked = await Promise.all(
        emails.slice(start, start + CONCURRENCY).map(async (email) => {
          const isLost =
            (await this.received(email, since)) && !(await this.received(email, since, ENGAGED));
          return isLost ? [email] : [];
        }),
      );
      unengaged.push(...checked.flat());
    }
    return unengaged;
  }

  /** @inheritdoc */
  async erase(email: string): Promise<void> {
    await this.client.adminCall("DELETE", "users/", { userIds: [this.client.userId(email)] });
  }

  /** @inheritdoc */
  async setup(): Promise<SetupReport> {
    await this.ensureGroup();
    const created = await createMissingEmails(this.client, this.context, CAMPAIGN_NAMES, {
      // A campaign is the operator's call, and reaches only the people who agreed.
      status: "NotStarted",
      subscriptionGroupId: this.#groupId,
    });
    return { created, toStart: created };
  }

  /**
   * Tell whether a contact received a message.
   *
   * @param email The contact.
   * @param since From when.
   * @param statuses The statuses that count; all of them by default.
   * @returns True when at least one message matches.
   */
  private async received(email: string, since: Date, statuses: string[] = []): Promise<boolean> {
    const query = new URLSearchParams({
      userId: this.client.userId(email),
      startDate: since.toISOString(),
      limit: "1",
    });
    for (const status of statuses) query.append("statuses", status);
    const response = await this.client.adminGet("deliveries/", query);
    return ((await response.json()) as { items: unknown[] }).items.length > 0;
  }

  /**
   * Create the subscription group of the marketing emails. Nobody is in it before they agree.
   *
   * @throws {Error} If the group takes people who did not agree.
   */
  private async ensureGroup(): Promise<void> {
    const groups = await this.client.list("subscription-groups");
    const group = groups.find(({ id }) => id === this.#groupId);
    if (!group) {
      await this.client.save("subscription-groups", {
        id: this.#groupId,
        name: "Marketing emails",
        type: "OptIn",
        channel: "Email",
      });
    } else if (group.type !== "OptIn") {
      throw new Error("marketing.dittofeed.marketingGroupId must be an opt-in subscription group");
    }
  }
}
