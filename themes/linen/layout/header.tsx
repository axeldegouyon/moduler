import { CartButton } from "@modulerjs/storefront";
import type { LogoProps } from "@modulerjs/storefront/theme";
import Link from "next/link";
import type { LinenText } from "../content/index.ts";
import { Logo } from "./logo.tsx";

/** The logo, the categories, the account and the cart. */
export function Header({ context }: LogoProps<LinenText>) {
  const { t, href, categories, pages } = context;
  const hasBlog = pages.some(({ kind }) => kind === "blog");
  return (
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
  );
}
