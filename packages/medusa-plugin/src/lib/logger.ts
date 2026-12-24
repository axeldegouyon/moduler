const EMAIL = /[^\s"'<>:,;=()[\]{}/]+@[^\s"'<>:,;=()[\]{}/]+\.[a-z]{2,}/gi;
const PHONE = /(?<![\w.-])\+?\d[\d\s().-]{7,}\d(?![\w-])/g;
const SECRET = /\b(?:sk|rk|whsec|pk)_[A-Za-z0-9_]{8,}|\bBearer\s+\S+|\bBasic\s+[A-Za-z0-9+/=]{8,}/g;
const URL_CREDENTIALS = /(\w+:\/\/)[^/\s:@]+:[^/\s@]+@/g;

/** Keys whose value is always personal or secret. */
const PRIVATE_KEYS =
  /(e_?mail|phone|address|first_?name|last_?name|full_?name|display_?name|customer_?name|recipient|postal|city|iban|card|token|secret|password|authorization|cookie|api_?key)/i;

const MAX_DEPTH = 6;

/**
 * Remove personal data and secrets from a text.
 *
 * @param text The text.
 * @returns The text with a placeholder for each match.
 */
export function scrubText(text: string): string {
  return text
    .replace(URL_CREDENTIALS, "$1[redacted]@")
    .replace(SECRET, "[secret]")
    .replace(EMAIL, "[email]")
    .replace(PHONE, (match) =>
      // Dates and timestamps look like phone numbers and are needed to read a log.
      /^\d{4}-\d{2}-\d{2}/.test(match) || match.replace(/\D/g, "").length < 9 ? match : "[phone]",
    );
}

/**
 * Remove personal data and secrets from any value before it is logged.
 *
 * @param value The value.
 * @param depth The current depth, to stop on deep or circular values.
 * @returns A copy that is safe to log.
 */
export function scrub(value: unknown, depth = 0): unknown {
  if (typeof value === "string") return scrubText(value);
  if (value === null || typeof value !== "object") return value;
  if (value instanceof Date) return value;
  if (depth >= MAX_DEPTH) return "[truncated]";
  if (value instanceof Error) {
    return {
      name: value.name,
      message: scrubText(value.message),
      stack: value.stack && scrubText(value.stack),
    };
  }
  if (Array.isArray(value)) return value.map((item) => scrub(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      PRIVATE_KEYS.test(key) ? "[redacted]" : scrub(item, depth + 1),
    ]),
  );
}

/** An error as the logs show it: without personal data or secrets. */
export type LoggedError = Record<string, unknown>;

type Level = "debug" | "info" | "warn" | "error";
const LEVELS: Record<Level, number> = { debug: 0, info: 1, warn: 2, error: 3 };

/** Medusa logger that writes one JSON object per line, without personal data. */
export class JsonLogger {
  readonly #write: (line: string) => void;
  #minimum: number;

  /**
   * @param level The lowest level written.
   * @param write Where lines go.
   * @param onError Told of each error too, for example to send it to an error tracker.
   */
  constructor(
    level: string = process.env.LOG_LEVEL ?? "info",
    write: (line: string) => void = (line) => void process.stdout.write(line),
    private readonly onError?: (error: LoggedError) => void,
  ) {
    this.#write = write;
    this.#minimum = LEVELS[level as Level] ?? LEVELS.info;
  }

  /** @param level The level to test. @returns True when it is written. */
  shouldLog(level: string): boolean {
    return (LEVELS[level as Level] ?? LEVELS.info) >= this.#minimum;
  }

  /** @param level The new lowest level. */
  setLogLevel(level: string): void {
    this.#minimum = LEVELS[level as Level] ?? LEVELS.info;
  }

  /** Restore the configured level. */
  unsetLogLevel(): void {
    this.setLogLevel(process.env.LOG_LEVEL ?? "info");
  }

  /** @param message The message. @param context Ids that help to find the cause. */
  debug(message: unknown, context?: object): void {
    this.#log("debug", message, context);
  }

  /** @param message The message. @param context Ids that help to find the cause. */
  info(message: unknown, context?: object): void {
    this.#log("info", message, context);
  }

  /** @param message The message. @param context Ids that help to find the cause. */
  warn(message: unknown, context?: object): void {
    this.#log("warn", message, context);
  }

  /** @param message The message or error. @param context The error, or ids. */
  error(message: unknown, context?: object): void {
    this.#log("error", message, context);
  }

  /** @param message The message. */
  log(message: unknown): void {
    this.#log("info", message);
  }

  /** @param message The message. */
  http(message: unknown): void {
    this.#log("info", message);
  }

  /** @param message The message. */
  panic(message: unknown): void {
    this.#log("error", message);
    process.exit(1);
  }

  /** @param message The step that starts. @returns An id for the matching end. */
  activity(message: string): string {
    this.#log("info", message);
    return message;
  }

  /** @param _id The activity. @param message Its progress. */
  progress(_id: string, message: string): void {
    this.#log("debug", message);
  }

  /** @param _id The activity. @param message Its result. @returns Nothing useful. */
  success(_id: string, message: string): Record<string, unknown> {
    this.#log("info", message);
    return {};
  }

  /** @param _id The activity. @param message Its error. @returns Nothing useful. */
  failure(_id: string, message: string): Record<string, unknown> {
    this.#log("error", message);
    return {};
  }

  /**
   * Write one line.
   *
   * @param level The level.
   * @param message The message or error.
   * @param context More fields.
   */
  #log(level: Level, message: unknown, context?: object): void {
    if (!this.shouldLog(level)) return;
    const body = message instanceof Error ? { error: scrub(message) } : { message: scrub(message) };
    const extra =
      context instanceof Error ? { error: scrub(context) } : (scrub(context ?? {}) as object);
    this.#write(`${JSON.stringify({ time: new Date(), level, ...body, ...extra })}\n`);
    if (level === "error") this.onError?.({ ...body, ...extra });
  }
}
