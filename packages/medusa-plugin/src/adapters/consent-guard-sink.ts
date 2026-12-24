import type { ConsentPurpose } from "@moduler/config";
import type { DeliveryResult } from "../modules/events/domain/delivery";
import type { AnalyticsSink, ConsentChecker, OutboundEvent } from "../services/events/ports";

/** Keeps events from a sink until the person agreed to its purpose. */
export class ConsentGuardSink implements AnalyticsSink {
  /**
   * @param inner The guarded sink.
   * @param consent Where choices are recorded.
   * @param purpose The purpose that must be agreed to.
   */
  constructor(
    private readonly inner: AnalyticsSink,
    private readonly consent: ConsentChecker,
    readonly purpose: ConsentPurpose,
  ) {}

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    const allowed = await this.consent.allows(event, this.purpose);
    return allowed ? this.inner.send(event) : { status: "SKIPPED_NO_CONSENT" };
  }
}
