import { CheckoutLayout } from "@modulerjs/storefront-kit/server";
import type { ReactNode } from "react";
import { loadContext } from "@/lib/pages";
import { theme } from "@/lib/theme";

/** The pages with one goal, such as the checkout: nothing leads away from them. */
export default async function FocusLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  const context = await loadContext(props);
  return (
    <CheckoutLayout context={context} logo={<theme.Logo context={context} />}>
      {props.children}
    </CheckoutLayout>
  );
}
