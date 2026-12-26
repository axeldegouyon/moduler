import type { Origins, BaseConfig } from "@modulerjs/config";

export interface SecurityPolicyOptions {
  /** Whether this is the development server, which needs `eval`. */
  isDevelopment?: boolean;
  /** The hosts of the pictures that are not on the store's own domain. */
  imageHosts?: readonly string[];
}

/**
 * Build the content security policy of a page.
 *
 * @param config The store config, which says which third parties the store uses.
 * @param options Whether this is the development server, and where pictures come from.
 * @returns The value of `Content-Security-Policy`.
 */
export function securityPolicy(config: BaseConfig, options: SecurityPolicyOptions = {}): string {
  const from = (kind: keyof Origins) =>
    config.integrations.flatMap(({ origins }) => origins[kind] ?? []);
  const stripe = config.payments.stripe ? ["https://js.stripe.com", "https://*.js.stripe.com"] : [];
  // Link, the wallet of Stripe that its payment form offers.
  const link = stripe.length ? ["https://link.com", "https://*.link.com"] : [];
  const frames = [
    ...(stripe.length ? [...stripe, "https://hooks.stripe.com", ...link] : []),
    ...from("frame"),
  ];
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
      ...from("script"),
    ],
    "style-src": ["'self'", "'unsafe-inline'", ...from("style")],
    "img-src": [
      "'self'",
      "data:",
      "blob:",
      ...images,
      ...(stripe.length ? ["https://*.stripe.com", "https://*.link.com"] : []),
      ...from("image"),
    ],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      ...(stripe.length ? ["https://api.stripe.com", ...link] : []),
      ...from("connect"),
    ],
    "frame-src": frames.length > 0 ? frames : ["'none'"],
    "object-src": ["'none'"],
    "base-uri": ["'self'"],
    "form-action": ["'self'"],
    "frame-ancestors": ["'none'"],
  };
  return Object.entries(policy)
    .map(([name, values]) => `${name} ${values.join(" ")}`)
    .join("; ");
}
