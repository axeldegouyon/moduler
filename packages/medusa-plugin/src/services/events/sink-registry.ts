import type { ContactResolver, EventName, EventSink } from "@modulerjs/config";
import { ConsentGuardSink } from "../../adapters/consent-guard-sink";
import { OutgoingWebhookSink } from "../../adapters/outgoing-webhook-sink";
import { decrypt } from "../../lib/crypto";
import type { ConsentChecker } from "./ports";

export interface WebhookTarget {
  url: string;
  purpose: "OPERATIONS" | "MARKETING";
  secret_encrypted: string;
}

/** Builds the sinks of a store and puts each one behind the consent it needs. */
export class SinkRegistry {
  /**
   * @param sinks The sinks the store config enables, by name.
   * @param consent Where choices are recorded.
   * @param contacts Finds who an event is about.
   * @param encryptionKey Decrypts the endpoint secrets.
   */
  constructor(
    private readonly sinks: Readonly<Record<string, EventSink>>,
    private readonly consent: ConsentChecker,
    private readonly contacts: ContactResolver,
    private readonly encryptionKey: string,
  ) {}

  /**
   * List the sinks that receive an event, without the webhook endpoints.
   *
   * @param event The event name.
   * @returns The sink names.
   */
  namesFor(event: EventName): string[] {
    return Object.entries(this.sinks).flatMap(([name, { events }]) =>
      !events || events.includes(event) ? [name] : [],
    );
  }

  /**
   * Get a sink, guarded.
   *
   * @param name The sink name stored on the delivery.
   * @returns The sink, or null when the store no longer enables it.
   */
  forName(name: string): EventSink | null {
    return Object.hasOwn(this.sinks, name) ? this.guard(this.sinks[name]) : null;
  }

  /**
   * Get the sink of a webhook endpoint, guarded.
   *
   * @param endpoint The endpoint.
   * @returns The sink.
   */
  forEndpoint(endpoint: WebhookTarget): EventSink {
    const secret = decrypt(endpoint.secret_encrypted, this.encryptionKey);
    return this.guard(new OutgoingWebhookSink({ ...endpoint, secret }, this.contacts));
  }

  /**
   * Put a sink behind the consent it needs.
   *
   * @param sink The sink.
   * @returns The sink itself when it needs no consent.
   */
  private guard(sink: EventSink): EventSink {
    return sink.purpose ? new ConsentGuardSink(sink, this.consent, sink.purpose) : sink;
  }
}
