import { batchInventoryItemLevelsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { UnitEconomics } from "../reporting/unit-economics";
import type { SupplierSync } from "./supplier-sync";

interface Dependencies {
  container: MedusaContainer;
  supply: Pick<SupplyModuleService, "listSupplierProducts">;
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
   * Fetch costs and stock from a supplier.
   *
   * @param supplierId The supplier; the active one by default.
   * @returns How many variants were updated.
   */
  async run(supplierId?: string): Promise<number> {
    const { isActive, updates } = await this.deps.sync.syncCatalog(supplierId);
    // The store sells what the active supplier has.
    if (!isActive) return updates.length;
    await this.setStock(
      new Map(
        updates.flatMap(({ variantId, stock }) => (stock === null ? [] : [[variantId, stock]])),
      ),
    );
    const changed = updates.filter((update) => update.cost !== update.previousCost);
    if (changed.length > 0) await this.checkMargins(changed.map((update) => update.variantId));
    return updates.length;
  }

  /** Set the stock to what is known of the active supplier, once it has replaced another. */
  async restoreStock(): Promise<void> {
    const products = await this.deps.supply.listSupplierProducts(
      { supplier: { is_active: true } } as never,
      { take: null as never },
    );
    await this.setStock(
      new Map(
        products.flatMap(({ variant_id, stock_qty }) =>
          stock_qty === null ? [] : [[variant_id, stock_qty]],
        ),
      ),
    );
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
          return [`${name}: ${contributionMarginPercent} %`];
        }
        if (breakEvenRoas === null || breakEvenRoas > settings.breakEvenRoasAlert) {
          return [`${name}: ROAS ${breakEvenRoas ?? "–"}`];
        }
        return [];
      });
    if (problems.length === 0) return;
    await alerts.raise("lowMargin", {
      products: `${problems.slice(0, 10).join("; ")}${problems.length > 10 ? "; …" : ""}`,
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
    if (wanted.size === 0) return;
    const location_id = store.default_location_id!;
    const levels = await container
      .resolve(Modules.INVENTORY)
      .listInventoryLevels(
        { inventory_item_id: [...wanted.keys()], location_id },
        { take: wanted.size },
      );
    // A variant that an operator added in the admin has no stock at the supplier's location yet.
    const stocked = new Set(levels.map(({ inventory_item_id }) => inventory_item_id));
    const create = [...wanted].flatMap(([inventory_item_id, stocked_quantity]) =>
      stocked.has(inventory_item_id) ? [] : [{ inventory_item_id, location_id, stocked_quantity }],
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
    if (create.length + update.length === 0) return;
    await batchInventoryItemLevelsWorkflow(container).run({
      input: { create, update, delete: [] },
    });
  }
}
