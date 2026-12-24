import type { StoreConfig } from "@moduler/config";

export interface SecurityPolicyOptions {
  /** Whether this is the development server, which needs `eval`. */
  isDevelopment?: boolean;
  /** The hosts of the pictures that are not on the store's own domain. */
  imageHosts?: readonly string[];
  /** The origins that the store's own payment providers load scripts and frames from. */
  paymentOrigins?: readonly string[];
}

/**
 * Build the content security policy of a page.
 *
 * @param config The store config, which says which third parties the store uses.
 * @param options Whether this is the development server, and more origins to allow.
 * @returns The value of `Content-Security-Policy`.
 */
export function securityPolicy(config: StoreConfig, options: SecurityPolicyOptions = {}): string {
  const { payments, analytics, flags } = config;
  const { paymentOrigins = [] } = options;
  const tracker = [
    ...(analytics.umami ? [new URL(analytics.umami.scriptUrl).origin] : []),
    ...analytics.origins,
  ];
  const stripe = payments.stripe ? ["https://js.stripe.com", "https://*.js.stripe.com"] : [];
  const paypal = payments.paypal ? ["https://*.paypal.com", "https://*.paypalobjects.com"] : [];
  const meta = flags.metaCapi ? ["https://connect.facebook.net"] : [];
  const images = (options.imageHosts ?? []).map((host) =>
    host.startsWith("localhost") ? `http://${host}` : `https://${host}`,
  );
  const policy: Record<string, readonly string[]> = {
    "default-src": ["'self'"],
    // Static pages cannot carry a nonce, and Next starts them with inline scripts.
    "script-src": [
      "'self'",
      "'unsafe-inline'",
      ...(options.isDevelopment ? ["'unsafe-eval'"] : []),
      ...stripe,
      ...paypal,
      ...paymentOrigins,
      ...meta,
      ...tracker,
    ],
    "style-src": ["'self'", "'unsafe-inline'"],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      ...images,
      ...(stripe.length ? ["https://*.stripe.com"] : []),
      ...paypal,
      ...paymentOrigins,
      ...(meta.length ? ["https://www.facebook.com"] : []),
      ...tracker,
    ],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      ...tracker,
      ...(stripe.length ? ["https://api.stripe.com"] : []),
      ...paypal,
      ...paymentOrigins,
      ...(meta.length ? ["https://www.facebook.com", "https://connect.facebook.net"] : []),
    ],
    "frame-src": [
      ...(stripe.length ? [...stripe, "https://hooks.stripe.com"] : []),
      ...paypal,
      ...paymentOrigins,
      ...(stripe.length || paypal.length || paymentOrigins.length ? [] : ["'none'"]),
    ],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(policy)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
