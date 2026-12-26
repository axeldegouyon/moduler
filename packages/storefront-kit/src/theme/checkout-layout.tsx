import Link from "next/link";
import type { ReactNode } from "react";
import { ConsentSettingsButton } from "../consent/banner.js";
import type { ThemeContext } from "./contract.js";

const LEGAL = ["terms", "privacy", "legal-notice", "contact"];

/**
 * The pages with one goal, such as the checkout: nothing leads away from them. It is the same in
 * every theme, which gives it its logo, its colours and its fonts.
 */
export function CheckoutLayout(props: {
  context: Pick<ThemeContext, "pages" | "href">;
  /** The logo of the theme. */
  logo: ReactNode;
  children: ReactNode;
}) {
  const { pages, href } = props.context;
  const legal = LEGAL.flatMap((role) => pages.find((page) => page.role === role) ?? []);
  return (
    <>
      <header className="mk-focus-header">{props.logo}</header>
      <main id="content" tabIndex={-1}>
        {props.children}
      </main>
      <footer className="mk-focus-footer">
        <ul>
          {legal.map((page) => (
            <li key={page.slug}>
              <Link href={href(`/${page.slug}`)} target="_blank">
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
