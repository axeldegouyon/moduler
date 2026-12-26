import { defineTheme } from "@modulerjs/storefront-kit/theme";
import { Blog, Content } from "./articles.js";
import { CategoryLayout } from "./category.js";
import { Home } from "./home.js";
import { Layout, Logo } from "./layout.js";
import { AfterPurchase, Landing, ProductLayout } from "./product.js";
import type { DefaultThemeText } from "./texts.js";

export type { DefaultThemeText } from "./texts.js";

/**
 * A plain and light design, the starting point of the others. The home page shows
 * `/images/hero.webp`, a file of the store.
 */
export default defineTheme<DefaultThemeText>({
  color: "#ffffff",
  Logo,
  Layout,
  Home,
  Blog,
  Content,
  Landing,
  AfterPurchase,
  // One layout is enough here. A theme that has several chooses one from what it receives.
  productLayout: () => ProductLayout,
  categoryLayout: () => CategoryLayout,
});
