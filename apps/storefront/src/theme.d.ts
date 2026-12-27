/** The theme that the store config names: `next.config.ts` finds it when the app is built. */
declare module "@theme/index" {
  import type { Theme } from "@modulerjs/storefront-kit/theme";
  import type { ThemeMessages } from "@store/settings/messages";

  const theme: Theme<keyof ThemeMessages>;
  export default theme;
}
