import {
  CartDrawer,
  ConsentBanner,
  directionOf,
  messagesFor,
  StoreProvider,
  TrackingScripts,
} from "@modulerjs/storefront";
import { storeUrl } from "@modulerjs/storefront/server";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { loadModule } from "@/lib/modules";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";
import { loadTheme } from "@/lib/theme";
import "@modulerjs/storefront/styles.css";

export async function generateMetadata(): Promise<Metadata> {
  const config = await store.readConfig();
  const { name } = config.identity;
  return {
    metadataBase: new URL(storeUrl(config)),
    title: { default: name, template: `%s – ${name}` },
  };
}
export async function generateViewport(): Promise<Viewport> {
  return { themeColor: (await loadTheme()).color };
}

/** Pages are built at their first visit, because the backend does not run during the build. */
export const generateStaticParams = () => [];

/** What every page has: the texts, the cart, the privacy choice and the measuring tools. */
export default async function RootLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale, t } = await loadPage(props);
  const { stylesheet } = await store.readTheme();
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body>
        {/* After the styles of the package, whose precedence Next sets, to replace what it wants. */}
        <link rel="stylesheet" href={stylesheet} precedence="theme" />
        <a href="#content" className="skip-link">
          {t("nav.skip")}
        </a>
        <StoreProvider
          config={await store.readPublicConfig()}
          locale={locale}
          messages={messagesFor(locale)}
          policyVersion={await store.pages.policyVersion(locale)}
          loadModule={loadModule}
        >
          {props.children}
          <CartDrawer />
          <ConsentBanner policyPath={await store.pages.pathOf(locale, "cookies")} />
          <TrackingScripts />
        </StoreProvider>
      </body>
    </html>
  );
}
