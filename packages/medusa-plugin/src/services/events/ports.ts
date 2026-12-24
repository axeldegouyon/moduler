import type { ConsentPurpose, EventName } from "@moduler/config";
import type { DeliveryResult } from "../../modules/events/domain/delivery";

/** The person an event is about, when the store knows their email. */
export interface Contact {
  email: string;
  phone?: string | null;
  firstName?: string | null;
  locale?: string | null;
}

export interface OutboundEvent {
  eventId: string;
  name: EventName;
  schemaVersion: number;
  occurredAt: Date;
  subjectId: string;
  customerId: string | null;
  properties: Record<string, unknown>;
  /** For the sinks that need it by contract; never part of what other tools receive. */
  userAgent?: string | null;
}

/** A destination of commerce events. */
export interface AnalyticsSink {
  /** The consent the sink needs, or null when it needs none. */
  readonly purpose: ConsentPurpose | null;
  /** @param event The event. @returns What was done; a temporary failure is a RETRY. */
  send(event: OutboundEvent): Promise<DeliveryResult>;
}

/** Tells whether a person agreed to a purpose. */
export interface ConsentChecker {
  allows(
    subject: { subjectId: string; customerId?: string | null },
    purpose: ConsentPurpose,
  ): Promise<boolean>;
}

/** Finds who an event is about. */
export interface ContactResolver {
  resolve(event: OutboundEvent): Promise<Contact | null>;
}

/** The marketing tool, as the application needs it. */
export interface MarketingGateway {
  identify(profile: { email: string; locale: string; optIn?: boolean }): Promise<void>;
  setSubscription(email: string, subscribed: boolean): Promise<void>;
  /** List the contacts who received campaigns since a date and opened none. */
  listUnengaged(emails: string[], since: Date): Promise<string[]>;
  /** @returns Among the given emails, those that opted out in the tool. */
  listOptOuts(emails: string[]): Promise<string[]>;
  erase(email: string): Promise<void>;
}

/** Sends one transactional email. */
export interface TransactionalMailer {
  send(message: {
    messageId: string;
    template: string;
    to: string;
    locale?: string;
    data: Record<string, unknown>;
  }): Promise<void>;
}
