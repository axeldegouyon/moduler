import type { BaseConfig } from "@modulerjs/config";
import { type NextRequest, NextResponse } from "next/server";
import { LOCALE_COOKIE } from "./data/cookies.js";
import { type RedirectSource, Redirects } from "./redirects.js";
import { securityPolicy, type SecurityPolicyOptions } from "./security-policy.js";

/** What the proxy does besides adding a language. */
export interface StoreProxyOptions extends SecurityPolicyOptions {
  /** Where the old addresses are read. Without it, they are missing pages. */
  redirects?: RedirectSource;
}

/**
 * Build what runs before each page: it sends an address without a language to the one the
 * visitor chose, or else their browser's, for example `/r/anna` to `/fr/r/anna`. It sends the old
 * address of a product, a category or a page to the new one, for good, and adds the security
 * policy of the store. The app calls it from its `proxy.ts`.
 *
 * @param config The store config.
 * @param options Where the old addresses are, and what the security policy allows besides the
 *   third parties of the config.
 * @returns The proxy.
 */
export function storeProxy(config: BaseConfig, options: StoreProxyOptions = {}) {
  const { redirects: source, ...policyOptions } = options;
  const policy = securityPolicy(config, policyOptions);
  const redirects = source && new Redirects(source, config);
  const isLocal = config.identity.domain.startsWith("localhost");
  return async (request: NextRequest): Promise<NextResponse> => {
    const moved = await redirects?.find(request.nextUrl.pathname);
    const response = moved ? movedResponse(request, moved) : localeResponse(config, request);
    response.headers.set("Content-Security-Policy", policy);
    if (!isLocal) {
      response.headers.set("Strict-Transport-Security", "max-age=31536000");
    }
    return response;
  };
}

/** @param request A request. @param pathname The new address. @returns The way there, for good. */
function movedResponse(request: NextRequest, pathname: string): NextResponse {
  const url = request.nextUrl.clone();
  url.pathname = pathname;
  const response = NextResponse.redirect(url, 301);
  // Browsers would keep it for ever, and the address can be given to something else one day.
  response.headers.set("Cache-Control", "public, max-age=3600");
  return response;
}

/** @param config The locales. @param request A request. @returns The page, or the way to it. */
function localeResponse(config: BaseConfig, request: NextRequest): NextResponse {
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
  config: Pick<BaseConfig, "locales" | "defaultLocale">,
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
