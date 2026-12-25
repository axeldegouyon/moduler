import { randomUUID } from "node:crypto";
import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectManager,
  InjectTransactionManager,
  MedusaContext,
  MedusaService,
} from "@medusajs/framework/utils";
import {
  type ConsentPurpose,
  type DeliveryResult,
  EVENT_SCHEMA_VERSION,
  type EventName,
  type EventProperties,
  parseEventProperties,
} from "@modulerjs/config";
import { lockKey, sql } from "../../lib/sql";
import { isConsentValid } from "./domain/consent";
import { type DeliveryStatus, nextAttemptAt } from "./domain/delivery";
import {
  ConsentRecord,
  EventDelivery,
  EventOutbox,
  InboundWebhook,
  PrivacyRequest,
  WebhookEndpoint,
} from "./models";

export type OutboxRecord = InferTypeOf<typeof EventOutbox>;
export type DeliveryRecord = InferTypeOf<typeof EventDelivery>;
export type EndpointRecord = InferTypeOf<typeof WebhookEndpoint>;

/** Name of the sink that posts to the operator's webhook endpoints. */
export const WEBHOOK_SINK = "webhook";

/** How long a claimed delivery stays reserved if its worker stops. */
const LEASE_MS = 5 * 60_000;

export interface PublishInput<N extends EventName = EventName> {
  name: N;
  subjectId: string;
  customerId?: string | null;
  properties: EventProperties<N>;
  occurredAt?: Date;
  /** The visitor's browser, given only with marketing consent. */
  userAgent?: string | null;
  /** Makes a repeated publication return the first event. */
  eventId?: string;
}

/** Outbox, deliveries, consent records, webhook endpoints and webhook inbox. */
export default class EventsModuleService extends MedusaService({
  ConsentRecord,
  EventDelivery,
  EventOutbox,
  InboundWebhook,
  PrivacyRequest,
  WebhookEndpoint,
}) {
  /**
   * Write an event and one delivery per sink in the same transaction.
   *
   * @param input The event; its properties are checked against the allow-list.
   * @param sinks Names of the store's built-in sinks.
   * @param sharedContext Medusa's transaction context.
   * @returns The id of the event, and whether it is new.
   * @throws {InvalidEventError} If a property is missing, invalid or not listed.
   */
  @InjectTransactionManager()
  async publish<N extends EventName>(
    input: PublishInput<N>,
    sinks: readonly string[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ eventId: string; created: boolean }> {
    const properties = parseEventProperties(input.name, input.properties);
    const eventId = input.eventId ?? randomUUID();
    await lockKey(sharedContext, eventId);
    const [existing] = await this.listEventOutboxes({ event_id: eventId }, {}, sharedContext);
    if (existing) return { eventId, created: false };

    await this.createEventOutboxes(
      {
        event_id: eventId,
        name: input.name,
        schema_version: EVENT_SCHEMA_VERSION,
        subject_id: input.subjectId,
        customer_id: input.customerId ?? null,
        properties: properties as Record<string, unknown>,
        user_agent: input.userAgent ?? null,
        occurred_at: input.occurredAt ?? new Date(),
      },
      sharedContext,
    );
    const endpoints = await this.listWebhookEndpoints({ is_active: true }, {}, sharedContext);
    const now = new Date();
    const targets = [
      ...sinks.map((sink) => ({ sink, endpoint_id: null as string | null })),
      ...endpoints
        .filter((endpoint) => (endpoint.event_types as unknown as string[]).includes(input.name))
        .map((endpoint) => ({ sink: WEBHOOK_SINK, endpoint_id: endpoint.id })),
    ];
    if (targets.length > 0) {
      await this.createEventDeliveries(
        targets.map((target) => ({ ...target, event_id: eventId, next_attempt_at: now })),
        sharedContext,
      );
    }
    return { eventId, created: true };
  }

  /**
   * Reserve deliveries that are due, so that two workers never send the same one.
   *
   * @param limit How many to reserve.
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns The reserved deliveries with their event, oldest first.
   */
  @InjectTransactionManager()
  async claimDueDeliveries(
    limit: number,
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<DeliveryRecord[]> {
    const claimed = await sql<{ id: string }[]>(
      sharedContext,
      `update event_delivery set next_attempt_at = ?, updated_at = now()
       where id in (
         select id from event_delivery
         where status = 'PENDING' and next_attempt_at <= ? and deleted_at is null
         order by next_attempt_at limit ? for update skip locked
       ) returning id`,
      [new Date(now.getTime() + LEASE_MS), now, limit],
    );
    if (claimed.length === 0) return [];
    return (await this.listEventDeliveries(
      { id: claimed.map((row) => row.id) },
      { relations: ["event", "endpoint"], order: { created_at: "ASC" }, take: limit },
      sharedContext,
    )) as DeliveryRecord[];
  }

  /**
   * Store the outcome of a delivery attempt, and disable an endpoint that keeps failing.
   *
   * @param deliveryId The delivery.
   * @param result What the sink did.
   * @param maxFailures Failures in a row after which an endpoint is disabled.
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns The delivery's status, and the endpoint when this attempt disabled it.
   */
  @InjectTransactionManager()
  async recordDelivery(
    deliveryId: string,
    result: DeliveryResult,
    maxFailures: number,
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ status: DeliveryStatus; disabledEndpointId: string | null }> {
    const delivery = await this.retrieveEventDelivery(deliveryId, {}, sharedContext);
    const attempts = delivery.attempts + 1;
    const retryAt = result.status === "RETRY" ? nextAttemptAt(attempts, now) : null;
    const status: DeliveryStatus =
      result.status === "RETRY" ? (retryAt ? "PENDING" : "FAILED") : result.status;
    await this.updateEventDeliveries(
      {
        id: deliveryId,
        attempts,
        status,
        next_attempt_at: retryAt,
        response_code: "responseCode" in result ? (result.responseCode ?? null) : null,
        sent_at: status === "SENT" ? now : null,
      },
      sharedContext,
    );
    const endpointId = delivery.endpoint_id;
    if (!endpointId || (result.status !== "SENT" && result.status !== "RETRY")) {
      return { status, disabledEndpointId: null };
    }
    const failed = result.status === "RETRY";
    const [endpoint] = await sql<{ just_disabled: boolean }[]>(
      sharedContext,
      `update webhook_endpoint e
       set consecutive_failures = case when ? then e.consecutive_failures + 1 else 0 end,
           is_active = e.is_active and not (? and e.consecutive_failures + 1 >= ?),
           updated_at = now()
       from (select id, is_active from webhook_endpoint where id = ? for update) previous
       where e.id = previous.id
       returning previous.is_active and not e.is_active as just_disabled`,
      [failed, failed, maxFailures, endpointId],
    );
    return { status, disabledEndpointId: endpoint?.just_disabled ? endpointId : null };
  }

  /**
   * Queue a delivery again, at an operator's request.
   *
   * @param deliveryId A failed delivery.
   */
  async resendDelivery(deliveryId: string): Promise<void> {
    await this.updateEventDeliveries({
      id: deliveryId,
      status: "PENDING",
      attempts: 0,
      next_attempt_at: new Date(),
    });
  }

  /**
   * Store a visitor's choice, one row per purpose.
   *
   * @param choice Who chose, what, and the policy they were shown.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async recordConsent(
    choice: {
      subjectId: string;
      customerId?: string | null;
      policyVersion: string;
      purposes: Record<ConsentPurpose, boolean>;
    },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    const recordedAt = new Date();
    await this.createConsentRecords(
      (Object.entries(choice.purposes) as [ConsentPurpose, boolean][]).map(
        ([purpose, granted]) => ({
          subject_id: choice.subjectId,
          customer_id: choice.customerId ?? null,
          purpose,
          granted,
          policy_version: choice.policyVersion,
          recorded_at: recordedAt,
        }),
      ),
      sharedContext,
    );
  }

  /**
   * Tell whether a purpose is allowed. The visitor's own choice wins; the customer's
   * latest choice, on any device, applies only when this visitor made none.
   *
   * @param subject The visitor and, when known, the customer.
   * @param purpose The purpose.
   * @param validDays Days after which a choice is asked again.
   * @param now The current time.
   * @param sharedContext Medusa's context.
   * @returns True only with a valid agreement.
   */
  @InjectManager()
  async allows(
    subject: { subjectId: string; customerId?: string | null },
    purpose: ConsentPurpose,
    validDays: number,
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    const latest = async (filter: { subject_id: string } | { customer_id: string }) => {
      const [record] = await this.listConsentRecords(
        { ...filter, purpose },
        { order: { recorded_at: "DESC" }, take: 1 },
        sharedContext,
      );
      return record;
    };
    const own = await latest({ subject_id: subject.subjectId });
    if (own || !subject.customerId) return isConsentValid(own, validDays, now);
    const known = await latest({ customer_id: subject.customerId });
    return isConsentValid(known, validDays, now);
  }

  /**
   * Run a webhook's processing once per external id. A repeat waits for the first call,
   * then does nothing; a call whose processing failed runs again when it is repeated.
   *
   * @param source The supplier or payment provider.
   * @param externalEventId The sender's id for the event.
   * @param process The work to do. It must be safe to run again after a failure.
   * @param sharedContext Medusa's transaction context.
   * @returns True when the work ran, false for a repeat.
   */
  @InjectTransactionManager()
  async processWebhookOnce(
    source: string,
    externalEventId: string,
    process: () => Promise<void>,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    await lockKey(sharedContext, `webhook:${source}:${externalEventId}`);
    const [known] = await this.listInboundWebhooks(
      { source, external_event_id: externalEventId },
      {},
      sharedContext,
    );
    if (known) return false;
    const receivedAt = new Date();
    await process();
    await this.createInboundWebhooks(
      {
        source,
        external_event_id: externalEventId,
        received_at: receivedAt,
        processed_at: new Date(),
      },
      sharedContext,
    );
    return true;
  }
}
