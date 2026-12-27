import type { ReactNode } from "react";
import { loadContext } from "@/lib/pages";
import { theme } from "@/lib/theme";

/** The pages people browse, with the header, the navigation and the footer of the theme. */
export default async function ShopLayout(props: {
  children: ReactNode;
  params: Promise<{ locale: string }>;
}) {
  return <theme.Layout context={await loadContext(props)}>{props.children}</theme.Layout>;
}
