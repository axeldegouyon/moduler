import "server-only";
import type { BuiltTheme } from "@moduler/storefront/theme";
import { themes } from "@/generated/themes";
import { store } from "./storefront";

/**
 * Read the design of the store. Every folder of `local/themes/` is in the build, and the admin
 * chooses one of them while the store runs.
 *
 * @returns The theme, with the screens that it replaces and what the modules show.
 */
export async function loadTheme(): Promise<BuiltTheme> {
  const { name } = await store.readTheme();
  return (await themes[name]!()).default;
}
