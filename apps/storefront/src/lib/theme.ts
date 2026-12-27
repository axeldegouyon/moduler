import "server-only";
import type { Theme } from "@modulerjs/storefront/theme";
import { store } from "./storefront";

/**
 * Read the design of the store. Every folder of `local/themes/` is in the build, and the admin chooses
 * one of them while the store runs.
 *
 * @returns The theme.
 */
export async function loadTheme(): Promise<Theme<string>> {
  const { name } = await store.readTheme();
  const file = (await import(`../../../../local/themes/${name}/index.ts`)) as {
    default: Theme<string>;
  };
  return file.default;
}
