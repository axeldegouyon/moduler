import { ReferralNotice } from "@modulerjs/storefront";
import type { LayoutProps } from "@modulerjs/storefront/theme";
import type { LinenText } from "../content/index.ts";
import { Footer } from "./footer.tsx";
import { Header } from "./header.tsx";

/** The pages people browse, with the whole navigation. */
export function StandardLayout({ context, children }: LayoutProps<LinenText>) {
  return (
    <>
      <Header context={context} />
      <ReferralNotice />
      <main id="content" tabIndex={-1}>
        {children}
      </main>
      <Footer context={context} />
    </>
  );
}
