import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import type { SettingValues } from "@modulerjs/config";
import { setupStore } from "@modulerjs/medusa-plugin/services/store/setup";

/**
 * Prepare the database: the settings it does not have yet, then what the store config says, such
 * as regions, taxes, languages and shipping options. It runs at every deployment, and changes
 * neither a product nor a setting that exists.
 *
 * `SETUP_SETTINGS` holds the first settings of a new store, as JSON; `npm run deploy` writes it.
 *
 * @param args Medusa's container.
 * @throws If the config or a first setting cannot be applied.
 */
export default async function configure({ container }: ExecArgs): Promise<void> {
  const answers = JSON.parse(process.env.SETUP_SETTINGS || "{}") as SettingValues;
  const { publishableKey } = await setupStore(container, answers);
  // The storefront reads its key from this file, so nobody has to copy it.
  const file = resolve(process.env.PUBLISHABLE_KEY_FILE ?? "../../.store/publishable-key");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, publishableKey);
  container.resolve("logger").info("The store config is applied");
}
