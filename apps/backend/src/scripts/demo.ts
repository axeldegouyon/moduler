import { join } from "node:path";
import type { ExecArgs } from "@medusajs/framework/types";
import type { SettingValues } from "@modulerjs/config";
import { getRuntime } from "@modulerjs/medusa-plugin/runtime";
import { importCatalogFile } from "@modulerjs/medusa-plugin/services/store/import";
import { root } from "../env";

/** Settings that show more of the store than the defaults do. An operator can change them. */
const SAMPLE_SETTINGS: SettingValues = {
  "flags.affiliates": true,
  "returns.windowDays": 30,
  "shipping.freeOver": { eur: 60 },
  "shipping.packagingAllowanceG": 100,
};

/**
 * Fill an empty store with the sample products of `demo/` and sample settings. A store that
 * already sells something is left as it is.
 *
 * @param args Medusa's container.
 * @throws If the sample products cannot be imported.
 */
export default async function demo({ container }: ExecArgs): Promise<void> {
  const logger = container.resolve("logger");
  const report = await importCatalogFile(container, join(root, "demo/catalog.json"), {
    onlyWhenEmpty: true,
  });
  if (!report) return logger.info("The store has products: nothing was added");
  const { settings } = await getRuntime(container);
  await settings.change(SAMPLE_SETTINGS, "demo");
  logger.info(`Sample products: ${report.created}`);
}
