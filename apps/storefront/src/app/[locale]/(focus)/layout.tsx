import { ConsentSettingsButton } from "@modulerjs/storefront-kit";
import Link from "next/link";
import type { ReactNode } from "react";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";

/** The pages with one goal, such as the checkout: nothing leads away from them. */
export default async function FocusLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale } = await loadPage(props);
  const { identity } = await store.readConfig();
  const legal = ["terms", "privacy", "legal-notice", "contact"].flatMap(
    (slug) => store.pages.find(locale, slug) ?? [],
  );
  return (
    <>
      <header className="site-header focus-header">
        <span className="site-name">{identity.name}</span>
      </header>
      <main id="content" tabIndex={-1}>
        {props.children}
      </main>
      <footer className="site-footer focus-footer">
        <ul>
          {legal.map((page) => (
            <li key={page.slug}>
              <Link href={`/${locale}/${page.slug}`} target="_blank">
                {page.title}
              </Link>
            </li>
          ))}
          <li>
            <ConsentSettingsButton />
          </li>
        </ul>
      </footer>
    </>
  );
}
