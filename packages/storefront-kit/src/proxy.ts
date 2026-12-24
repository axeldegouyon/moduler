import type { StoreConfig } from "@moduler/config";
import { type NextRequest, NextResponse } from "next/server";

/**
 * Send an address without a language to the visitor's own, for example `/r/anna` to
 * `/fr/r/anna`. The app calls it from its `proxy.ts`.
 *
 * @param config The store config.
 * @returns The proxy.
 */
export function localeProxy(config: Pick<StoreConfig, "locales" | "defaultLocale">) {
  return (request: NextRequest): NextResponse => {
    const { pathname } = request.nextUrl;
    if (config.locales.includes(pathname.split("/")[1]!)) return NextResponse.next();
    const url = request.nextUrl.clone();
    const locale = pickLocale(config, request.headers.get("accept-language"));
    url.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
    return NextResponse.redirect(url);
  };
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
