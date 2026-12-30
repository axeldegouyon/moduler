import "server-only";
import type { MessageKey } from "@moduler/storefront";
import {
  type ModuleRoute,
  modulePage as pageOf,
  pageMetadata,
  readContext,
  type View,
} from "@moduler/storefront/server";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { store } from "./storefront";
import { loadTheme } from "./theme";

interface LocaleParams {
  params: Promise<{ locale: string }>;
}

/**
 * Read the locale of a page.
 *
 * @param props The props of the page.
 * @returns The locale, and what writes the texts of the theme and of the storefront package. A
 *   language the store does not have is a missing page.
 */
export async function loadPage({ params }: LocaleParams) {
  const { locale } = await params;
  const { locales } = await store.readConfig();
  if (!locales.includes(locale)) notFound();
  const { theme } = await loadTheme();
  const { t } = await store.readShop(locale, theme.content);
  return { locale, t };
}

/** @param props The props of a page. @returns What the theme receives in all its parts. */
export async function loadContext(props: LocaleParams) {
  const { locale } = await loadPage(props);
  const { theme, parts } = await loadTheme();
  return readContext(store, { locale, content: theme.content, parts });
}

/** @param route The page of a module, as the build found it. @returns What the file of the page exports. */
export const modulePage = (route: ModuleRoute) =>
  pageOf({ loadContext, readThemeName: async () => (await store.readTheme()).name }, route);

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
export function privateMetadata(path: string, title: MessageKey) {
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
