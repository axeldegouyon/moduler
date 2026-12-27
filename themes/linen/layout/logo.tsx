import type { LogoProps } from "@modulerjs/storefront/theme";
import type { LinenText } from "../content/index.ts";

/** The name of the store. Replace it with a picture for a store that has a logo. */
export function Logo({ context }: LogoProps<LinenText>) {
  return <span className="site-name">{context.config.identity.name}</span>;
}
