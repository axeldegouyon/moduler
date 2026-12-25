import { randomUUID } from "node:crypto";
import { MedusaError } from "@medusajs/framework/utils";
import { EVENT_SCHEMA_VERSION, type EventName } from "@modulerjs/config";
import { encrypt, randomToken } from "../../lib/crypto";
import { assertPublicHttpsUrl, ForbiddenDestinationError } from "../../lib/public-https";
import type EventsModuleService from "../../modules/events/service";
import type { SinkRegistry } from "../events/sink-registry";

export interface EndpointInput {
  url: string;
  eventTypes: EventName[];
  purpose: "OPERATIONS" | "MARKETING";
}

/** Events about an order, its delivery or a subscription; the rest describes behaviour. */
const OPERATIONS = /^(order\.(?!cross_sell_due)|subscription\.)/;

/** Manages the addresses that receive the store's events. */
export class WebhookEndpoints {
  /**
   * @param events Where endpoints and deliveries are stored.
   * @param sinks Sends the test event.
   * @param encryptionKey Encrypts the secrets.
   */
  constructor(
    private readonly events: EventsModuleService,
    private readonly sinks: Pick<SinkRegistry, "forEndpoint">,
    private readonly encryptionKey: string,
  ) {}

  /**
   * Add an endpoint.
   *
   * @param input Its address, events and purpose.
   * @param operatorId Who adds it.
   * @returns The endpoint and its secret, which is never shown again.
   * @throws {MedusaError} If the address is not public HTTPS or an event does not fit the purpose.
   */
  async create(input: EndpointInput, operatorId: string): Promise<{ id: string; secret: string }> {
    validate(input);
    const secret = `whsec_${randomToken()}`;
    const endpoint = await this.events.createWebhookEndpoints({
      url: input.url,
      event_types: input.eventTypes,
      purpose: input.purpose,
      secret_encrypted: encrypt(secret, this.encryptionKey),
      updated_by: operatorId,
    });
    return { id: endpoint.id, secret };
  }

  /**
   * Change an endpoint, or turn it on or off.
   *
   * @param id The endpoint.
   * @param changes What changes.
   * @param operatorId Who changes it.
   * @throws {MedusaError} If the result would not be valid.
   */
  async update(
    id: string,
    changes: Partial<EndpointInput> & { isActive?: boolean },
    operatorId: string,
  ): Promise<void> {
    const current = await this.events.retrieveWebhookEndpoint(id);
    const next: EndpointInput = {
      url: changes.url ?? current.url,
      eventTypes: changes.eventTypes ?? (current.event_types as EventName[]),
      purpose: changes.purpose ?? current.purpose,
    };
    validate(next);
    await this.events.updateWebhookEndpoints({
      id,
      url: next.url,
      event_types: next.eventTypes,
      purpose: next.purpose,
      updated_by: operatorId,
      ...(changes.isActive !== undefined && {
        is_active: changes.isActive,
        consecutive_failures: 0,
      }),
    });
  }

  /**
   * Replace the secret of an endpoint.
   *
   * @param id The endpoint.
   * @param operatorId Who asks.
   * @returns The new secret, which is never shown again.
   */
  async rotateSecret(id: string, operatorId: string): Promise<string> {
    const secret = `whsec_${randomToken()}`;
    await this.events.updateWebhookEndpoints({
      id,
      secret_encrypted: encrypt(secret, this.encryptionKey),
      updated_by: operatorId,
    });
    return secret;
  }

  /**
   * Send a signed test event, which carries no data.
   *
   * @param id The endpoint.
   * @returns Whether the endpoint accepted it, and its response code.
   */
  async sendTest(id: string): Promise<{ accepted: boolean; responseCode: number | null }> {
    const endpoint = await this.events.retrieveWebhookEndpoint(id);
    // The purpose is dropped, because a test event is about nobody and needs no consent.
    const result = await this.sinks.forEndpoint({ ...endpoint, purpose: "OPERATIONS" }).send({
      eventId: randomUUID(),
      name: "webhook.test" as EventName,
      schemaVersion: EVENT_SCHEMA_VERSION,
      occurredAt: new Date(),
      subjectId: randomUUID(),
      customerId: null,
      properties: {},
    });
    return {
      accepted: result.status === "SENT",
      responseCode: "responseCode" in result ? (result.responseCode ?? null) : null,
    };
  }
}

/**
 * Check an endpoint before it is saved.
 *
 * @param input The endpoint.
 * @throws {MedusaError} If the address or an event is refused.
 */
function validate(input: EndpointInput): void {
  try {
    assertPublicHttpsUrl(input.url);
  } catch (error) {
    if (!(error instanceof ForbiddenDestinationError)) throw error;
    throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message);
  }
  if (input.purpose !== "OPERATIONS") return;
  const behaviour = input.eventTypes.filter((name) => !OPERATIONS.test(name));
  if (behaviour.length > 0) {
    throw new MedusaError(
      MedusaError.Types.INVALID_DATA,
      `Only a MARKETING endpoint can receive: ${behaviour.join(", ")}`,
    );
  }
}
