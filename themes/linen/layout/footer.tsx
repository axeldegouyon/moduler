import { ConsentSettingsButton, LocaleSwitcher } from "@modulerjs/storefront";
import type { LogoProps } from "@modulerjs/storefront/theme";
import Link from "next/link";
import type { LinenText } from "../content/index.ts";

/** The links that the law asks for in every page, the languages and the company. */
export function Footer({ context }: LogoProps<LinenText>) {
  const { t, href, config, pages } = context;
  const { identity, flags } = config;
  const help = [
    { path: "/order-status", label: t("footer.order") },
    { path: "/withdrawal", label: t("withdrawal.link") },
    { path: "/privacy-request", label: t("footer.privacy") },
    ...(flags.affiliates ? [{ path: "/affiliates", label: t("footer.affiliates") }] : []),
  ];
  return (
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
  );
}
