import { batchInventoryItemLevelsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@moduler/config";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { UnitEconomics } from "../reporting/unit-economics";
import type { SupplierSync } from "./supplier-sync";

interface Dependencies {
  container: MedusaContainer;
  sync: Pick<SupplierSync, "syncCatalog">;
  economics: Pick<UnitEconomics, "listVariants">;
  alerts: Pick<OperatorAlerts, "raise">;
  settings: StoreConfig["economics"];
}

/** Copies the supplier's stock into Medusa and warns when a cost breaks a margin. */
export class CatalogSync {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Fetch costs and stock from the supplier.
   *
   * @returns How many variants were updated.
   */
  async run(): Promise<number> {
    const updates = await this.deps.sync.syncCatalog();
    await this.setStock(
      new Map(
        updates.flatMap(({ variantId, stock }) => (stock === null ? [] : [[variantId, stock]])),
      ),
    );
    const changed = updates.filter((update) => update.cost !== update.previousCost);
    if (changed.length > 0) await this.checkMargins(changed.map((update) => update.variantId));
    return updates.length;
  }

  /**
   * Alert the operator about variants below the margin floor or above the break-even ROAS
   * the store accepts. Prices are never changed automatically.
   *
   * @param changedVariantIds Only these variants and the bundles that hold them; all when omitted.
   */
  async checkMargins(changedVariantIds?: string[]): Promise<void> {
    const { economics, settings, alerts } = this.deps;
    const variants = await economics.listVariants();
    const changed = changedVariantIds && new Set(changedVariantIds);
    const problems = variants
      .filter((entry) => !changed || entry.componentIds.some((id) => changed.has(id)))
      .flatMap(({ sku, title, contributionMarginPercent, breakEvenRoas }) => {
        const name = sku ?? title;
        if (contributionMarginPercent < settings.marginFloorPercent) {
          return [`${name}: margin ${contributionMarginPercent} %`];
        }
        if (breakEvenRoas === null || breakEvenRoas > settings.breakEvenRoasAlert) {
          return [`${name}: break-even ROAS ${breakEvenRoas ?? "none"}`];
        }
        return [];
      });
    if (problems.length === 0) return;
    await alerts.raise({
      title: "Products below the margin you set",
      description: `${problems.slice(0, 10).join("; ")}${problems.length > 10 ? "; …" : ""}`,
    });
  }

  /**
   * Set what can be sold of each variant.
   *
   * @param stock What the supplier has, by variant.
   */
  async setStock(stock: ReadonlyMap<string, number>): Promise<void> {
    if (stock.size === 0) return;
    const { container } = this.deps;
    const [store] = await container.resolve(Modules.STORE).listStores();
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["id", "inventory_items.inventory_item_id"],
      filters: { id: [...stock.keys()] },
    });
    const variants = data as unknown as {
      id: string;
      inventory_items: { inventory_item_id: string }[];
    }[];
    const wanted = new Map(
      variants.flatMap(({ id, inventory_items: [item] }) =>
        item ? [[item.inventory_item_id, stock.get(id)!] as const] : [],
      ),
    );
    const levels = await container.resolve(Modules.INVENTORY).listInventoryLevels(
      {
        inventory_item_id: [...wanted.keys()],
        location_id: store.default_location_id!,
      },
      { take: wanted.size },
    );
    const update = levels.flatMap((level) => {
      // The supplier has already counted the orders that Medusa still holds as reserved.
      const quantity = wanted.get(level.inventory_item_id)! + Number(level.reserved_quantity);
      return quantity === Number(level.stocked_quantity)
        ? []
        : [
            {
              inventory_item_id: level.inventory_item_id,
              location_id: level.location_id,
              stocked_quantity: quantity,
            },
          ];
    });
    if (update.length === 0) return;
    await batchInventoryItemLevelsWorkflow(container).run({
      input: { create: [], update, delete: [] },
    });
  }
}
