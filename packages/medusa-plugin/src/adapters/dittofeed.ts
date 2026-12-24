import { randomUUID } from "node:crypto";
import { hashEmail } from "../lib/crypto";
import type { DeliveryResult } from "../modules/events/domain/delivery";
import type {
  AnalyticsSink,
  ContactResolver,
  MarketingGateway,
  OutboundEvent,
  TransactionalMailer,
} from "../services/events/ports";

const TIMEOUT_MS = 10_000;
const PAGE_SIZE = 100;
/** Delivery statuses that show interest in a campaign. */
const ENGAGED = ["DFEmailOpened", "DFEmailClicked"];

export interface DittofeedOptions {
  url: string;
  workspaceId: string;
  marketingGroupId: string;
  writeKey: string;
  adminKey: string;
  storeId: string;
  /** Key of the profile ids, so that an email is never used as an id. */
  signingSecret: string;
}

interface Resource {
  id: string;
  name: string;
  type?: string;
}

/** Raised when Dittofeed refuses a request; carries the status only. */
export class DittofeedError extends Error {
  /** @param operation What was asked. @param status The HTTP status. */
  constructor(
    operation: string,
    readonly status: number,
  ) {
    super(`Dittofeed ${operation} failed with status ${status}`);
    this.name = "DittofeedError";
  }
}

/** HTTP client of the store's Dittofeed. Transactional emails are events that start a journey. */
export class DittofeedClient implements MarketingGateway, TransactionalMailer {
  /** @param options Address, workspace and keys. @param http The HTTP client. */
  constructor(
    private readonly options: DittofeedOptions,
    private readonly http: typeof fetch = (input, init) => fetch(input, init),
  ) {}

  /** @inheritdoc */
  async identify(profile: { email: string; locale: string; optIn?: boolean }): Promise<void> {
    await this.publicCall("identify", {
      messageId: randomUUID(),
      userId: this.userId(profile.email),
      traits: { email: profile.email, locale: profile.locale, storeId: this.options.storeId },
    });
    if (profile.optIn !== undefined) await this.setSubscription(profile.email, profile.optIn);
  }

  /** @inheritdoc */
  async setSubscription(email: string, subscribed: boolean): Promise<void> {
    await this.adminCall("PUT", "subscription-groups/assignments", {
      userUpdates: [
        {
          userId: this.userId(email),
          changes: { [this.options.marketingGroupId]: subscribed },
        },
      ],
    });
  }

  /** @inheritdoc */
  async listOptOuts(emails: string[]): Promise<string[]> {
    const optedOut: string[] = [];
    for (let start = 0; start < emails.length; start += PAGE_SIZE) {
      const byId = new Map(
        emails.slice(start, start + PAGE_SIZE).map((email) => [this.userId(email), email]),
      );
      const response = await this.adminCall("POST", "users/", {
        userIds: [...byId.keys()],
        includeSubscriptions: true,
        limit: PAGE_SIZE,
      });
      const { users } = (await response.json()) as {
        users: { id: string; subscriptions?: { id: string; subscribed: boolean }[] }[];
      };
      for (const user of users) {
        const marketing = user.subscriptions?.find(
          (subscription) => subscription.id === this.options.marketingGroupId,
        );
        const email = byId.get(user.id);
        if (email && marketing && !marketing.subscribed) optedOut.push(email);
      }
    }
    return optedOut;
  }

  /**
   * Tell who received campaigns since a date without opening or clicking any.
   *
   * @param emails The contacts to check.
   * @param since The start of the period.
   * @returns The emails without a sign of interest.
   * @throws {DittofeedError} If Dittofeed refuses a request.
   */
  async listUnengaged(emails: string[], since: Date): Promise<string[]> {
    const unengaged: string[] = [];
    for (const email of emails) {
      const received = await this.countDeliveries(email, since, []);
      if (received === 0) continue;
      const engaged = await this.countDeliveries(email, since, ENGAGED);
      if (engaged === 0) unengaged.push(email);
    }
    return unengaged;
  }

  /** @param email A contact. @param since From when. @param statuses Which ones. @returns How many, up to one. */
  private async countDeliveries(email: string, since: Date, statuses: string[]): Promise<number> {
    const query = new URLSearchParams({
      workspaceId: this.options.workspaceId,
      userId: this.userId(email),
      startDate: since.toISOString(),
      limit: "1",
    });
    for (const status of statuses) query.append("statuses", status);
    const response = await this.call(
      "GET",
      `/api/admin/deliveries/?${query}`,
      `Bearer ${this.options.adminKey}`,
    );
    return ((await response.json()) as { items: unknown[] }).items.length;
  }

  /** @inheritdoc */
  async erase(email: string): Promise<void> {
    await this.adminCall("DELETE", "users/", { userIds: [this.userId(email)] });
  }

  /** @inheritdoc */
  async send(message: Parameters<TransactionalMailer["send"]>[0]): Promise<void> {
    await this.publicCall("track", {
      messageId: message.messageId,
      userId: this.userId(message.to),
      event: `transactional.${message.template}`,
      properties: { ...message.data, email: message.to, locale: message.locale },
    });
  }

  /**
   * Record an event on a profile.
   *
   * @param email The profile's email.
   * @param event The event; its id lets Dittofeed drop a repeat.
   */
  async track(email: string, event: OutboundEvent): Promise<void> {
    await this.publicCall("track", {
      messageId: event.eventId,
      userId: this.userId(email),
      event: event.name,
      timestamp: event.occurredAt.toISOString(),
      properties: event.properties,
    });
  }

  /**
   * List the resources of a kind in the workspace.
   *
   * @param kind The resources.
   * @returns The resources.
   * @throws {DittofeedError} If the call is refused.
   */
  async list(kind: "journeys" | "subscription-groups" | "user-properties"): Promise<Resource[]> {
    const { workspaceId, adminKey } = this.options;
    const response = await this.call(
      "GET",
      `/api/admin/${kind}/?${new URLSearchParams({ workspaceId })}`,
      `Bearer ${adminKey}`,
    );
    // A plain list, or an object with the list as its only value.
    const answer = (await response.json()) as object;
    return (Array.isArray(answer) ? answer : Object.values(answer)[0]) as Resource[];
  }

  /**
   * Create a resource of the workspace, or replace the one with the same name.
   *
   * @param kind The kind of resource.
   * @param resource The resource.
   * @returns Its id.
   * @throws {DittofeedError} If the call is refused.
   */
  async save(
    kind: "journeys" | "subscription-groups" | "user-properties" | "content/templates",
    resource: { name: string } & Record<string, unknown>,
  ): Promise<string> {
    const path = kind === "content/templates" ? kind : `${kind}/`;
    const response = await this.adminCall("PUT", path, resource);
    return ((await response.json()) as Resource).id;
  }

  /** @param email An email. @returns The stable, pseudonymous id of its profile. */
  private userId(email: string): string {
    return hashEmail(email, this.options.signingSecret);
  }

  /**
   * Call the write API.
   *
   * @param operation The endpoint.
   * @param body The request.
   * @throws {DittofeedError} If the call is refused.
   */
  private async publicCall(operation: "identify" | "track", body: object): Promise<void> {
    await this.call("POST", `/api/public/apps/${operation}`, this.options.writeKey, body);
  }

  /**
   * Call the admin API.
   *
   * @param method The HTTP method.
   * @param path The endpoint.
   * @param body The request, without the workspace.
   * @returns The response.
   * @throws {DittofeedError} If the call is refused.
   */
  private adminCall(method: string, path: string, body: object): Promise<Response> {
    return this.call(method, `/api/admin/${path}`, `Bearer ${this.options.adminKey}`, {
      workspaceId: this.options.workspaceId,
      ...body,
    });
  }

  /**
   * Send a request.
   *
   * @param method The HTTP method.
   * @param path The path.
   * @param authorization The authorization header.
   * @param body The JSON body.
   * @returns The response.
   * @throws {DittofeedError} If the status is not a success.
   */
  private async call(
    method: string,
    path: string,
    authorization: string,
    body?: object,
  ): Promise<Response> {
    const response = await this.http(new URL(path, this.options.url), {
      method,
      headers: { "content-type": "application/json", authorization },
      ...(body && { body: JSON.stringify(body) }),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok) throw new DittofeedError(`${method} ${path}`, response.status);
    return response;
  }
}

/** Sends events to Dittofeed, only for people whose email the store knows. */
export class DittofeedSink implements AnalyticsSink {
  readonly purpose = null;

  /** @param client The client. @param contacts Finds the email of an event. */
  constructor(
    private readonly client: DittofeedClient,
    private readonly contacts: ContactResolver,
    private readonly enrich: (
      event: OutboundEvent,
      locale: string | null,
    ) => Promise<object> = async () => ({}),
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const contact = await this.contacts.resolve(event);
    if (!contact) return { status: "SKIPPED_NO_EMAIL" };
    try {
      const links = await this.enrich(event, contact.locale ?? null);
      await this.client.track(contact.email, {
        ...event,
        properties: { ...event.properties, ...links },
      });
      return { status: "SENT" };
    } catch (error) {
      return {
        status: "RETRY",
        responseCode: error instanceof DittofeedError ? error.status : undefined,
      };
    }
  }
}
