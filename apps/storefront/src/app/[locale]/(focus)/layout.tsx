import { CheckoutLayout } from "@moduler/storefront/server";
import type { ReactNode } from "react";
import { loadContext } from "@/lib/pages";
import { loadTheme } from "@/lib/theme";

/** The pages with one goal, such as the checkout: nothing leads away from them. */
export default async function FocusLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const { theme } = await loadTheme();
  const context = await loadContext(props);
  return (
    <CheckoutLayout context={context} logo={<theme.Logo context={context} />}>
      {props.children}
    </CheckoutLayout>
  );
}
