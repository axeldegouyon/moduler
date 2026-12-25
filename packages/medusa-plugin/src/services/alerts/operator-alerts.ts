import { type AlertName, adminTextsFor } from "@modulerjs/languages/admin";
import { type TextValues, translator } from "@modulerjs/languages";

/** An alert, as the operators read it. */
export interface OperatorAlert {
  title: string;
  description: string;
}

interface AlertLogger {
  error(message: string, context?: object): void;
}

const DAY_MS = 86_400_000;

/**
 * Tell whether a problem that lasts must be reported now.
 *
 * @param alertedAt When it was last reported.
 * @param now The current time.
 * @returns True the first time, then once a day.
 */
export function isAlertDue(alertedAt: Date | null, now: Date): boolean {
  return !alertedAt || now.getTime() - new Date(alertedAt).getTime() >= DAY_MS;
}

/** Channel that shows an alert to the operators. */
export type AlertChannel = (alert: OperatorAlert) => Promise<void>;

/** Tells the operators that something needs them, in the logs and on every channel. */
export class OperatorAlerts {
  /**
   * @param logger The logger, which always writes in English.
   * @param channels Where alerts are shown.
   * @param locale The language of the operators.
   */
  constructor(
    private readonly logger: AlertLogger,
    private readonly channels: readonly AlertChannel[],
    private readonly locale = "en",
  ) {}

  /**
   * Raise an alert. A channel that fails never stops the work that raised it.
   *
   * @param name What happened.
   * @param values Order numbers, ids and errors; never customer data.
   */
  async raise(name: AlertName, values: TextValues = {}): Promise<void> {
    const english = alertText("en", name, values);
    this.logger.error(`Operator alert: ${english.title}`, { alert: english.description });
    const alert = alertText(this.locale, name, values);
    const results = await Promise.allSettled(this.channels.map((channel) => channel(alert)));
    for (const result of results) {
      if (result.status === "rejected") {
        this.logger.error("An alert channel failed", { cause: String(result.reason) });
      }
    }
  }
}

/**
 * Write an alert.
 *
 * @param locale The language.
 * @param name What happened.
 * @param values The values of its text.
 * @returns The alert.
 */
function alertText(locale: string, name: AlertName, values: TextValues): OperatorAlert {
  const t = translator(adminTextsFor(locale), locale);
  return { title: t(`alert.${name}.title`), description: t(`alert.${name}.text`, values) };
}
