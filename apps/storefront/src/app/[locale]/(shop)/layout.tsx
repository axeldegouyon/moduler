import {
  CartButton,
  ConsentSettingsButton,
  LocaleSwitcher,
  ReferralNotice,
} from "@modulerjs/storefront-kit";
import Link from "next/link";
import type { ReactNode } from "react";
import { loadPage } from "@/lib/pages";
import { store } from "@/lib/storefront";

/** The pages people browse, with the whole navigation. */
export default async function ShopLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { locale, t } = await loadPage(props);
  const { identity, flags } = await store.readConfig();
  const categories = (await store.catalog.listCategories(locale)).filter(
    (category) => !category.parent,
  );
  const pages = store.pages.list(locale).filter((page) => page.footer);
  return (
    <>
      <header className="site-header">
        <Link href={`/${locale}`} className="site-name">
          {identity.name}
        </Link>
        <nav aria-label={t("nav.main")} className="site-nav">
          <ul>
            {categories.map((category) => (
              <li key={category.id}>
                <Link href={`/${locale}/categories/${category.handle}`}>{category.name}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <div className="site-tools">
          <Link href={`/${locale}/account`}>{t("nav.account")}</Link>
          <CartButton />
        </div>
      </header>
      <ReferralNotice />
      <main id="content" tabIndex={-1}>
        {props.children}
      </main>
      <footer className="site-footer">
        <nav aria-label={t("footer.pages")}>
          <h2>{t("footer.pages")}</h2>
          <ul>
            {pages.map((page) => (
              <li key={page.slug}>
                <Link href={`/${locale}/${page.slug}`}>{page.title}</Link>
              </li>
            ))}
          </ul>
        </nav>
        <nav aria-label={t("footer.help")}>
          <h2>{t("footer.help")}</h2>
          <ul>
            <li>
              <Link href={`/${locale}/order-status`}>{t("footer.order")}</Link>
            </li>
            <li>
              <Link href={`/${locale}/withdrawal`}>{t("withdrawal.link")}</Link>
            </li>
            <li>
              <Link href={`/${locale}/privacy-request`}>{t("footer.privacy")}</Link>
            </li>
            {flags.affiliates && (
              <li>
                <Link href={`/${locale}/affiliates`}>{t("footer.affiliates")}</Link>
              </li>
            )}
            <li>
              <ConsentSettingsButton />
            </li>
          </ul>
        </nav>
        <div>
          <LocaleSwitcher />
          <p>
            {identity.legalEntity.name}, {identity.legalEntity.address}
          </p>
        </div>
      </footer>
    </>
  );
}
