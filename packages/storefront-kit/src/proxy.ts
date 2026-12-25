import type { StoreConfig } from "@modulerjs/config";
import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE } from "./data/cookies.js";
import { securityPolicy, type SecurityPolicyOptions } from "./security-policy.js";

/**
 * Build what runs before each page: it sends an address without a language to the one the
 * visitor chose, or else their browser's, for example `/r/anna` to `/fr/r/anna`, and adds the security policy of the store. The app
 * calls it from its `proxy.ts`.
 *
 * @param config The store config.
 * @param options What the security policy allows besides the third parties of the config.
 * @returns The proxy.
 */
export function storeProxy(config: StoreConfig, options: SecurityPolicyOptions = {}) {
  const policy = securityPolicy(config, options);
  const isLocal = config.identity.domain.startsWith("localhost");
  return (request: NextRequest): NextResponse => {
    const response = localeResponse(config, request);
    response.headers.set("Content-Security-Policy", policy);
    if (!isLocal) {
      response.headers.set("Strict-Transport-Security", "max-age=31536000");
    }
    return response;
  };
}

/** @param config The locales. @param request A request. @returns The page, or the way to it. */
function localeResponse(config: StoreConfig, request: NextRequest): NextResponse {
  const { pathname } = request.nextUrl;
  if (config.locales.includes(pathname.split("/")[1]!)) return NextResponse.next();
  const url = request.nextUrl.clone();
  const chosen = request.cookies.get(LOCALE_COOKIE)?.value ?? "";
  const locale = config.locales.includes(chosen)
    ? chosen
    : pickLocale(config, request.headers.get("accept-language"));
  url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(url);
}

/**
 * Pick the locale that suits a browser best.
 *
 * @param config The store's locales.
 * @param header The browser's `accept-language`.
 * @returns A locale of the store; the default one when none suits.
 */
export function pickLocale(
  config: Pick<StoreConfig, "locales" | "defaultLocale">,
  header: string | null,
): string {
  const { locales, defaultLocale } = config;
  const wanted = (header ?? "")
    .split(",")
    .map((entry) => {
      const [tag = "", quality] = entry.trim().split(";q=");
      return { tag: tag.toLowerCase(), quality: quality ? Number(quality) : 1 };
    })
    .filter(({ tag, quality }) => tag && quality > 0)
    .sort((a, b) => b.quality - a.quality);
  for (const { tag } of wanted) {
    const exact = locales.find((locale) => locale.toLowerCase() === tag);
    if (exact) return exact;
    const [language] = tag.split("-");
    if (defaultLocale.split("-")[0] === language) return defaultLocale;
    const similar = locales.find((locale) => locale.split("-")[0] === language);
    if (similar) return similar;
  }
  return defaultLocale;
}
