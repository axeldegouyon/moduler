import type { DeliveryResult, EventName, OutboundEvent } from "@moduler/config";
import type EventsModuleService from "../../modules/events/service";
import type { DeliveryRecord } from "../../modules/events/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { SinkRegistry } from "./sink-registry";

const BATCH = 50;
const CONCURRENCY = 10;
const MAX_BATCHES = 20;

/** Delivers the outbox to the sinks. */
export class EventDispatcher {
  /**
   * @param events The outbox.
   * @param sinks The sinks.
   * @param alerts The operator alerts.
   * @param maxFailures Failures in a row after which a webhook endpoint is disabled.
   */
  constructor(
    private readonly events: Pick<EventsModuleService, "claimDueDeliveries" | "recordDelivery">,
    private readonly sinks: Pick<SinkRegistry, "forName" | "forEndpoint">,
    private readonly alerts: Pick<OperatorAlerts, "raise">,
    private readonly maxFailures: number,
  ) {}

  /**
   * Send every delivery that is due. A sink that lost events raises one alert, whatever their
   * number.
   *
   * @returns How many deliveries were attempted.
   */
  async dispatchPending(): Promise<number> {
    let attempted = 0;
    const lost = new Map<string, string[]>();
    for (let batch = 0; batch < MAX_BATCHES; batch++) {
      const deliveries = await this.events.claimDueDeliveries(BATCH);
      const queue = [...deliveries];
      const worker = async () => {
        for (let next = queue.shift(); next; next = queue.shift()) {
          await this.deliver(next, lost);
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      attempted += deliveries.length;
      if (deliveries.length < BATCH) break;
    }
    for (const [sink, events] of lost) {
      await this.alerts.raise({
        title: "Events were not delivered",
        description: `${events.length} to ${sink} failed for 24 hours, the first is ${events[0]}`,
      });
    }
    return attempted;
  }

  /**
   * Send one delivery and record its outcome.
   *
   * @param delivery The reserved delivery.
   * @param lost Collects the events that failed for good, by sink.
   */
  private async deliver(delivery: DeliveryRecord, lost: Map<string, string[]>): Promise<void> {
    const { event, endpoint } = delivery;
    let result: DeliveryResult;
    try {
      const sink = endpoint ? this.sinks.forEndpoint(endpoint) : this.sinks.forName(delivery.sink);
      const outbound: OutboundEvent = {
        eventId: event.event_id,
        name: event.name as EventName,
        schemaVersion: event.schema_version,
        occurredAt: new Date(event.occurred_at),
        subjectId: event.subject_id,
        customerId: event.customer_id,
        properties: event.properties as Record<string, unknown>,
        userAgent: event.user_agent,
      };
      result = sink ? await sink.send(outbound) : { status: "RETRY" };
    } catch {
      result = { status: "RETRY" };
    }
    const outcome = await this.events.recordDelivery(delivery.id, result, this.maxFailures);
    if (outcome.status === "FAILED") {
      const { order_number } = event.properties as { order_number?: number };
      const name = order_number ? `${event.name} (order ${order_number})` : event.name;
      lost.set(delivery.sink, [...(lost.get(delivery.sink) ?? []), name]);
    }
    if (outcome.disabledEndpointId) {
      await this.alerts.raise({
        title: "A webhook endpoint was disabled",
        description: `Endpoint ${outcome.disabledEndpointId} failed too many times in a row`,
      });
    }
  }
}
