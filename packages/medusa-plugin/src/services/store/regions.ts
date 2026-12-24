import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";

/**
 * Map the regions of the store config to Medusa's.
 *
 * @param container Medusa's container.
 * @returns Medusa's region id, by id in the store config.
 */
export async function regionIds(container: MedusaContainer): Promise<Map<string, string>> {
  const regions = await container.resolve(Modules.REGION).listRegions({}, { take: 1000 });
  return new Map(
    regions.flatMap((region) => {
      const key = region.metadata?.moduler_id;
      return typeof key === "string" ? [[key, region.id] as const] : [];
    }),
  );
}
