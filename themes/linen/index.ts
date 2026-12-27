import { defineTheme } from "@modulerjs/storefront/theme";
import { StandardCategory } from "./category/standard.tsx";
import { Logo } from "./layout/logo.tsx";
import { StandardLayout } from "./layout/standard.tsx";
import { AfterPurchase } from "./pages/after-purchase.tsx";
import { Blog } from "./pages/blog.tsx";
import { Content } from "./pages/content.tsx";
import { Home } from "./pages/home.tsx";
import { Landing } from "./pages/landing.tsx";
import content, { type LinenText } from "./content/index.ts";
import { StandardProduct } from "./product/standard.tsx";

export type { LinenText } from "./content/index.ts";

/**
 * Linen: a plain and light design, the starting point of the others. The home page shows
 * `/images/hero.webp`, a file of `apps/storefront/public`, until the store chooses its picture.
 *
 * Each file of `category/`, `layout/`, `pages/` and `product/` is one design, and this list says
 * which one is used. The emails are apart, in `email/`, because the backend sends them.
 */
export default defineTheme<LinenText>({
  color: "#ffffff",
  content,
  Logo,
  Layout: StandardLayout,
  Home,
  Blog,
  Content,
  Landing,
  AfterPurchase,
  // One design is enough here. A theme that has several chooses one from what it receives.
  productLayout: () => StandardProduct,
  categoryLayout: () => StandardCategory,
});
