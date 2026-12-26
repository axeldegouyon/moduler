import {
  CartButton,
  ConsentSettingsButton,
  LocaleSwitcher,
  ReferralNotice,
} from "@modulerjs/storefront-kit";
import type { LayoutProps, LogoProps } from "@modulerjs/storefront-kit/theme";
import Link from "next/link";
import type { DefaultThemeText } from "./texts.js";

/** The name of the store. Replace it with a picture for a store that has a logo. */
export function Logo({ context }: LogoProps<DefaultThemeText>) {
  return <span className="site-name">{context.config.identity.name}</span>;
}

/** The pages people browse, with the whole navigation. */
export function Layout({ context, children }: LayoutProps<DefaultThemeText>) {
  const { t, href, config, categories, pages } = context;
  const { identity, flags } = config;
  const hasBlog = pages.some(({ kind }) => kind === "blog");
  const help = [
    { path: "/order-status", label: t("footer.order") },
    { path: "/withdrawal", label: t("withdrawal.link") },
    { path: "/privacy-request", label: t("footer.privacy") },
    ...(flags.affiliates ? [{ path: "/affiliates", label: t("footer.affiliates") }] : []),
  ];
  return (
    <>
      <header className="site-header">
        <Link href={href("/")} className="site-home">
          <Logo context={context} />
        </Link>
        <nav aria-label={t("nav.main")} className="site-nav">
          <ul>
            {categories
              .filter((category) => !category.parent)
              .map((category) => (
                <li key={category.id}>
                  <Link href={href(`/categories/${category.handle}`)}>{category.name}</Link>
                </li>
              ))}
            {hasBlog && (
              <li>
                <Link href={href("/blog")}>{t("nav.blog")}</Link>
              </li>
            )}
          </ul>
        </nav>
        <div className="site-tools">
          <Link href={href("/account")}>{t("nav.account")}</Link>
          <CartButton />
        </div>
      </header>
      <ReferralNotice />
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <footer className="site-footer">
        <nav aria-label={t("footer.pages")}>
          <h2>{t("footer.pages")}</h2>
          <ul>
            {pages
              .filter((page) => page.footer)
              .map((page) => (
                <li key={page.slug}>
                  <Link href={href(`/${page.slug}`)}>{page.title}</Link>
                </li>
              ))}
          </ul>
        </nav>
        <nav aria-label={t("footer.help")}>
          <h2>{t("footer.help")}</h2>
          <ul>
            {help.map(({ path, label }) => (
              <li key={path}>
                <Link href={href(path)}>{label}</Link>
              </li>
            ))}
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
