import { createHmac } from "node:crypto";
import type { ConsentPurpose, EventName } from "@moduler/config";
import { ForbiddenDestinationError, postToPublicHttps } from "../lib/public-https";
import type { DeliveryResult } from "../modules/events/domain/delivery";
import type { AnalyticsSink, ContactResolver, OutboundEvent } from "../services/events/ports";

export const WEBHOOK_SIGNATURE_HEADER = "x-moduler-signature";
const TIMEOUT_MS = 10_000;

/** Event types that are useless to a CRM without the contact's email. */
const NEEDS_CONTACT: readonly EventName[] = ["contact.captured"];

/**
 * Sign a webhook, so that its receiver can check where it comes from and how old it is.
 *
 * @param body The exact body sent.
 * @param secret The endpoint's secret.
 * @param timestamp The time of the attempt, in seconds.
 * @returns The value of the signature header.
 */
export function signWebhook(body: string, secret: string, timestamp: number): string {
  const signature = createHmac("sha256", secret).update(`${timestamp}.${body}`).digest("hex");
  return `t=${timestamp},v1=${signature}`;
}

/** Posts events to one endpoint chosen by the operator. */
export class OutgoingWebhookSink implements AnalyticsSink {
  readonly purpose: ConsentPurpose | null;

  /**
   * @param endpoint The destination, its purpose and its decrypted secret.
   * @param contacts Finds the email of the events that need one.
   * @param post Sends the request to a public address only.
   */
  constructor(
    private readonly endpoint: {
      url: string;
      purpose: "OPERATIONS" | "MARKETING";
      secret: string;
    },
    private readonly contacts: ContactResolver,
    private readonly post: typeof postToPublicHttps = postToPublicHttps,
  ) {
    this.purpose = endpoint.purpose === "MARKETING" ? "MARKETING" : null;
  }

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const contact =
      this.endpoint.purpose === "MARKETING" && NEEDS_CONTACT.includes(event.name)
        ? await this.contacts.resolve(event)
        : null;
    const body = JSON.stringify({
      event_id: event.eventId,
      type: event.name,
      schema_version: event.schemaVersion,
      occurred_at: event.occurredAt.toISOString(),
      subject_id: event.subjectId,
      data: event.properties,
      ...(contact && { contact: { email: contact.email, first_name: contact.firstName ?? null } }),
    });
    try {
      const status = await this.post(
        this.endpoint.url,
        body,
        {
          "content-type": "application/json",
          "user-agent": "Moduler-Webhooks/1",
          [WEBHOOK_SIGNATURE_HEADER]: signWebhook(
            body,
            this.endpoint.secret,
            Math.floor(Date.now() / 1000),
          ),
        },
        TIMEOUT_MS,
      );
      const accepted = status >= 200 && status < 300;
      return { status: accepted ? "SENT" : "RETRY", responseCode: status };
    } catch (error) {
      if (error instanceof ForbiddenDestinationError) return { status: "RETRY", responseCode: 0 };
      return { status: "RETRY" };
    }
  }
}
