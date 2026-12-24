import type { StoreConfig } from "@moduler/config";
import { PageList } from "./pages/page-list.js";

/**
 * Build the security headers of every page.
 *
 * @param config The store config, which says which third parties the store uses.
 * @param options Whether this is the development server, where images come from, and the origins
 * that the store's own payment providers load scripts and frames from.
 * @returns The headers, as Next's `headers()` expects them.
 */
export function securityHeaders(
  config: StoreConfig,
  options: {
    isDevelopment?: boolean;
    imageHosts?: readonly string[];
    paymentOrigins?: readonly string[];
  } = {},
): { source: string; headers: { key: string; value: string }[] }[] {
  const { payments, analytics, flags } = config;
  const { paymentOrigins = [] } = options;
  const umami = analytics.umami ? [new URL(analytics.umami.scriptUrl).origin] : [];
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
      ...umami,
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
    ],
    "font-src": ["'self'"],
    "connect-src": [
      "'self'",
      ...umami,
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
  const isLocal = config.identity.domain.startsWith("localhost");
  return [
    {
      source: "/:path*",
      headers: [
        {
          key: "Content-Security-Policy",
          value: Object.entries(policy)
            .map(([name, values]) => `${name} ${values.join(" ")}`)
            .join("; "),
        },
        { key: "X-Content-Type-Options", value: "nosniff" },
        { key: "X-Frame-Options", value: "DENY" },
        { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
        {
          key: "Permissions-Policy",
          value: 'camera=(), microphone=(), geolocation=(), payment=(self "https://js.stripe.com")',
        },
        ...(isLocal
          ? []
          : [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" }]),
      ],
    },
  ];
}

/**
 * Check the store's content; a build must stop when a required page is missing.
 *
 * @param config The store config.
 * @param contentDirectory Where the MDX files are.
 * @throws {Error} If the content is not complete.
 */
export function checkContent(config: StoreConfig, contentDirectory: string): void {
  for (const warning of new PageList(contentDirectory, config.locales).check()) {
    process.emitWarning(warning);
  }
}
