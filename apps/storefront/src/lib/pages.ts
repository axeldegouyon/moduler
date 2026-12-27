import "server-only";
import { pageMetadata, readContext, type View } from "@modulerjs/storefront-kit/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { store } from "./storefront";
import { type StoreText, textsOf } from "./texts";

/** How the accepted payment methods are named above the button. */
const METHODS: Readonly<Record<string, string[]>> = {
  stripe: ["Visa", "Mastercard", "Apple Pay", "Google Pay"],
  paypal: ["PayPal"],
  system: ["Test"],
};

/** @returns The names of what the store accepts, in the order it chose. */
export function paymentMethods(): string[] {
  const providers = new Set(store.base.regions.flatMap((region) => region.paymentProviders));
  return [...providers].flatMap((provider) => METHODS[provider] ?? []);
}

interface LocaleParams {
  params: Promise<{ locale: string }>;
}

/**
 * Read the locale of a page.
 *
 * @param props The props of the page.
 * @returns The locale and its texts; a language the store does not have is a missing page.
 */
export async function loadPage({ params }: LocaleParams) {
  const { locale } = await params;
  if (!store.base.locales.includes(locale)) notFound();
  return { locale, ...textsOf(locale) };
}

/** @param props The props of a page. @returns What the theme receives in all its parts. */
export async function loadContext(props: LocaleParams) {
  const { locale, t } = await loadPage(props);
  return readContext(store, { locale, t, paymentMethods: paymentMethods() });
}

/**
 * Build the metadata of a page that the theme draws.
 *
 * @param load What prepares the page; null when it does not exist.
 * @returns Next's `generateMetadata`.
 */
export function viewMetadata<Props>(load: (props: Props) => Promise<View<unknown> | null>) {
  return async (props: Props): Promise<Metadata> => (await load(props))?.metadata ?? {};
}

/**
 * Build the metadata of a page about one visitor, which search engines must not list.
 *
 * @param path The page's path, without the locale.
 * @param title Its title, one of the texts.
 * @returns Next's `generateMetadata`.
 */
export function privateMetadata(path: string, title: Parameters<StoreText>[0]) {
  return async (props: LocaleParams): Promise<Metadata> => {
    const { locale, t } = await loadPage(props);
    return pageMetadata(await store.readConfig(), {
      locale,
      path,
      title: t(title),
      isPrivate: true,
    });
  };
}
