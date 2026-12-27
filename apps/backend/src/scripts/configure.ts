import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import { setupStore, type StoreAnswers } from "@modulerjs/core/services/store/setup";

/**
 * Prepare the database: what a new store starts with, then what the operators decided, such as the
 * regions, the taxes, the languages and the shipping options. It runs at every deployment, and
 * changes neither a product nor a setting that exists.
 *
 * `SETUP_ANSWERS` holds what a new store starts with, as JSON; `./moduler deploy` writes it.
 *
 * @param args Medusa's container.
 * @throws If something cannot be applied.
 */
export default async function configure({ container }: ExecArgs): Promise<void> {
  const answers = JSON.parse(process.env.SETUP_ANSWERS || "{}") as StoreAnswers;
  const { publishableKey } = await setupStore(container, answers);
  // The storefront reads its key from this file, so nobody has to copy it.
  const file = resolve(process.env.PUBLISHABLE_KEY_FILE ?? "../../.store/publishable-key");
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, publishableKey);
  container.resolve("logger").info("The store is ready");
}
