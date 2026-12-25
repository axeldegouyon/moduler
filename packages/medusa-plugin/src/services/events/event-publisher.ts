import type { EventName } from "@modulerjs/config";
import type EventsModuleService from "../../modules/events/service";
import type { PublishInput } from "../../modules/events/service";
import type { SinkRegistry } from "./sink-registry";

/** Writes commerce events to the outbox, from which every sink is served. */
export class EventPublisher {
  /** @param events The outbox. @param sinks The store's sinks. */
  constructor(
    private readonly events: Pick<EventsModuleService, "publish">,
    private readonly sinks: Pick<SinkRegistry, "namesFor">,
  ) {}

  /**
   * Publish an event.
   *
   * @param event The event.
   * @returns The id of the event, and whether it is new.
   * @throws {InvalidEventError} If a property is missing, invalid or not listed.
   */
  publish<N extends EventName>(
    event: PublishInput<N>,
  ): Promise<{ eventId: string; created: boolean }> {
    return this.events.publish(event, this.sinks.namesFor(event.name));
  }
}
