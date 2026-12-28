import * as Sentry from "@sentry/node";

const dsn = process.env.SENTRY_DSN;

if (dsn) {
  Sentry.init({
    dsn,
    environment: process.env.NODE_ENV,
    release: process.env.RELEASE,
    // Only what `reportError` sends leaves the server: no request, header or customer.
    defaultIntegrations: false,
    dataCollection: {
      userInfo: false,
      cookies: false,
      httpHeaders: false,
      httpBodies: [],
      urlQueryParams: false,
    },
  });
}

/**
 * Send an error of the logs to the error tracker, when the store has one. The logger already
 * removed personal data and secrets from it.
 *
 * @param entry What the logs show.
 */
export function reportError(entry: Record<string, unknown>): void {
  if (!dsn) return;
  const { message, error, ...context } = entry;
  const cause = error as { name?: string; message?: string; stack?: string } | undefined;
  Sentry.captureEvent({
    level: "error",
    message: String(message ?? cause?.message ?? "Unknown error"),
    extra: { ...context, stack: cause?.stack },
    // Errors with the same message are one problem, whatever the order.
    fingerprint: [String(message ?? cause?.name), cause?.message ?? ""],
  });
}
