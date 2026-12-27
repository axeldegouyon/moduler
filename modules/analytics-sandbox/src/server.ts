import {
  type ContextOf,
  defineServer,
  type DeliveryResult,
  type EventSink,
  type OutboundEvent,
} from "@modulerjs/config";
import { SandboxLog } from "@modulerjs/config/sandbox";
import analyticsSandbox from "./index.ts";

/** Receives the events of the store on the server, and writes them in `events.jsonl`. */
export class SandboxSink implements EventSink {
  readonly purpose = "ANALYTICS";
  readonly received: OutboundEvent[] = [];
  /** Refuses every event, to see the store try again. */
  isDown = false;
  readonly #log: SandboxLog;

  /** @param context Where the files go. */
  constructor({ settings }: Pick<ContextOf<typeof analyticsSandbox>, "settings">) {
    this.#log = new SandboxLog(settings.folder, "events");
  }

  /** @inheritdoc */
  async send(event: OutboundEvent): Promise<DeliveryResult> {
    if (this.isDown) return { status: "RETRY" };
    await this.#log.write(event);
    this.received.push(event);
    return { status: "SENT" };
  }
}

export default defineServer(analyticsSandbox, (context) => new SandboxSink(context));
