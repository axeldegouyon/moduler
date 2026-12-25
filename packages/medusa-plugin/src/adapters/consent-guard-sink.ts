import type { ConsentPurpose, DeliveryResult, EventSink, OutboundEvent } from "@modulerjs/config";
import type { ConsentChecker } from "../services/events/ports";

/** Keeps events from a sink until the person agreed to its purpose. */
export class ConsentGuardSink implements EventSink {
  /**
   * @param inner The guarded sink.
   * @param consent Where choices are recorded.
   * @param purpose The purpose that must be agreed to.
   */
  constructor(
    private readonly inner: EventSink,
    private readonly consent: ConsentChecker,
    readonly purpose: ConsentPurpose,
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const allowed = await this.consent.allows(event, this.purpose);
    return allowed ? this.inner.send(event) : { status: "SKIPPED_NO_CONSENT" };
  }
}
