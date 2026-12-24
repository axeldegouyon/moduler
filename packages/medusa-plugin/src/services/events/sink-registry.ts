import type { ConsentPurpose, EventName } from "@moduler/config";
import { ConsentGuardSink } from "../../adapters/consent-guard-sink";
import { OutgoingWebhookSink } from "../../adapters/outgoing-webhook-sink";
import { decrypt } from "../../lib/crypto";
import { type BuiltInSinks, SINK_EVENTS } from "./built-in-sinks";
import type { AnalyticsSink, ConsentChecker, ContactResolver } from "./ports";

export interface WebhookTarget {
  url: string;
  purpose: "OPERATIONS" | "MARKETING";
  secret_encrypted: string;
}

/** Builds the sinks of a store and puts each one behind the consent it needs. */
export class SinkRegistry {
  /**
   * @param builtIn The sinks the store config enables, by name.
   * @param consent Where choices are recorded.
   * @param contacts Finds who an event is about.
   * @param encryptionKey Decrypts the endpoint secrets.
   */
  constructor(
    private readonly builtIn: BuiltInSinks,
    private readonly consent: ConsentChecker,
    private readonly contacts: ContactResolver,
    private readonly encryptionKey: string,
  ) {}

  /**
   * List the built-in sinks that receive an event.
   *
   * @param event The event name.
   * @returns The sink names.
   */
  namesFor(event: EventName): string[] {
    return (Object.keys(this.builtIn) as (keyof BuiltInSinks)[]).filter((name) => {
      const accepted = SINK_EVENTS[name];
      return this.builtIn[name] && (!accepted || accepted.includes(event));
    });
  }

  /**
   * Get a built-in sink, guarded.
   *
   * @param name The sink name stored on the delivery.
   * @returns The sink, or null when the store no longer enables it.
   */
  forName(name: string): AnalyticsSink | null {
    const sink = this.builtIn[name as keyof BuiltInSinks];
    return sink ? this.guard(sink) : null;
  }

  /**
   * Get the sink of a webhook endpoint, guarded.
   *
   * @param endpoint The endpoint.
   * @returns The sink.
   */
  forEndpoint(endpoint: WebhookTarget): AnalyticsSink {
    const secret = decrypt(endpoint.secret_encrypted, this.encryptionKey);
    return this.guard(new OutgoingWebhookSink({ ...endpoint, secret }, this.contacts));
  }

  /**
   * Put a sink behind the consent it needs.
   *
   * @param sink The sink.
   * @returns The sink itself when it needs no consent.
   */
  private guard(sink: AnalyticsSink): AnalyticsSink {
    const purpose: ConsentPurpose | null = sink.purpose;
    return purpose ? new ConsentGuardSink(sink, this.consent, purpose) : sink;
  }
}
