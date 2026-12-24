export interface OperatorAlert {
  title: string;
  /** Order numbers and ids only; never customer data. */
  description: string;
}

interface AlertLogger {
  error(message: string, context?: object): void;
}

/** Channel that shows an alert to the operators. */
export type AlertChannel = (alert: OperatorAlert) => Promise<void>;

/** Tells the operators that something needs them, in the logs and on every channel. */
export class OperatorAlerts {
  /** @param logger The logger. @param channels Where alerts are shown. */
  constructor(
    private readonly logger: AlertLogger,
    private readonly channels: readonly AlertChannel[],
  ) {}

  /**
   * Raise an alert. A channel that fails never stops the work that raised it.
   *
   * @param alert The alert.
   */
  async raise(alert: OperatorAlert): Promise<void> {
    this.logger.error(`Operator alert: ${alert.title}`, { alert: alert.description });
    const results = await Promise.allSettled(this.channels.map((channel) => channel(alert)));
    for (const result of results) {
      if (result.status === "rejected") {
        this.logger.error("An alert channel failed", { cause: String(result.reason) });
      }
    }
  }
}
