import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import { setupStore } from "@moduler/core/services/store/setup";

/** What a new store starts with, as `./moduler setup --store` writes it in `local/.env`. */
const SETTINGS = {
  "identity.name": "MODULER_STORE_NAME",
  "identity.supportEmail": "MODULER_SUPPORT_EMAIL",
  "identity.legalEntity.name": "MODULER_COMPANY_NAME",
  "identity.legalEntity.address": "MODULER_COMPANY_ADDRESS",
  "identity.legalEntity.country": "MODULER_COMPANY_COUNTRY",
} as const;

/**
 * Prepare the database: what a new store starts with, then what the operators decided, such as the
 * regions, the taxes, the languages and the shipping options. It runs at every deployment, and
 * changes neither a product nor a setting that exists.
 *
 * @param args Medusa's container.
 * @throws If something cannot be applied.
 */
export default async function configure({ container }: ExecArgs): Promise<void> {
  const settings = Object.fromEntries(
    Object.entries(SETTINGS).flatMap(([key, name]) => {
      const value = process.env[name];
      return value ? [[key, value]] : [];
    }),
  );
  const defaultLocale = process.env.MODULER_LANGUAGE;
  const { publishableKey } = await setupStore(container, {
    settings,
    ...(defaultLocale && { setup: { defaultLocale } }),
  });
  // The storefront reads its key from this file, so nobody has to copy it.
  const file = resolve(process.env.PUBLISHABLE_KEY_FILE ?? "../../local/state/publishable-key");
  mkdirSync(dirname(file), { recursive: true, mode: 0o700 });
  writeFileSync(file, publishableKey);
  container.resolve("logger").info("The store is ready");
}
