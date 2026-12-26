import {
  CartDrawer,
  ConsentBanner,
  directionOf,
  StoreProvider,
  TrackingScripts,
} from "@modulerjs/storefront-kit";
import { storeUrl } from "@modulerjs/storefront-kit/server";
import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";
import { loadPage } from "@/lib/pages";
import { paymentRenderers } from "@/lib/payments";
import { store } from "@/lib/storefront";
import { theme } from "@/lib/theme";
import { trackers } from "@/lib/trackers";
import "@/theme.css";

export async function generateMetadata(): Promise<Metadata> {
  const { name } = (await store.readConfig()).identity;
  return {
    metadataBase: new URL(storeUrl(store.base)),
    title: { default: name, template: `%s – ${name}` },
  };
}
export const viewport: Viewport = { themeColor: theme.color };

/** Pages are built at their first visit, because the backend does not run during the build. */
export const generateStaticParams = () => [];

/** What every page has: the texts, the cart, the privacy choice and the measuring tools. */
export default async function RootLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale, messages, t } = await loadPage(props);
  return (
    <html lang={locale} dir={directionOf(locale)}>
      <body>
        <a href="#content" className="skip-link">
          {t("nav.skip")}
        </a>
        <StoreProvider
          config={await store.readPublicConfig()}
          locale={locale}
          messages={messages}
          policyVersion={await store.pages.policyVersion(locale)}
          paymentRenderers={paymentRenderers}
        >
          {props.children}
          <CartDrawer />
          <ConsentBanner policyPath={await store.pages.pathOf(locale, "cookies")} />
          <TrackingScripts trackers={trackers} />
        </StoreProvider>
      </body>
    </html>
  );
}
