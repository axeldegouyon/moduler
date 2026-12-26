import type { StoreConfig } from "@modulerjs/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { SyncReport } from "../../modules/supply/types";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { Suppliers } from "./suppliers";

/** Copies the supplier's rates, stock and costs, so that checkout never depends on it. */
export class SupplierSync {
  /**
   * @param supply The local copy.
   * @param suppliers The suppliers, with their adapters.
   * @param alerts The operator alerts.
   * @param shipping The store's shipping settings.
   */
  constructor(
    private readonly supply: SupplyModuleService,
    private readonly suppliers: Pick<Suppliers, "find" | "gateway">,
    private readonly alerts: Pick<OperatorAlerts, "raise">,
    private readonly shipping: Pick<StoreConfig["shipping"], "rateChangeAlertPercent">,
  ) {}

  /**
   * Refresh the shipping methods and rates.
   *
   * @param id The supplier; the active one by default.
   * @returns What was stored, and the changes above the alert threshold.
   * @throws {SupplierError} If the supplier cannot be read; the previous rates are kept.
   */
  async syncRates(id?: string): Promise<SyncReport> {
    const supplier = await this.suppliers.find(id);
    const gateway = this.suppliers.gateway(supplier);
    const [methods, rates] = await Promise.all([
      gateway.listShippingMethods(),
      gateway.fetchShippingRates(),
    ]);
    const report = await this.supply.replaceShippingRates(
      supplier.id,
      { methods, rates },
      this.shipping.rateChangeAlertPercent,
    );
    if (report.alerts.length > 0) {
      await this.alerts.raise("ratesChanged", {
        changes: report.alerts
          .slice(0, 10)
          .map(
            (alert) =>
              `${alert.methodCode} ${alert.countryCode} ≥ ${alert.weightFromG} g: ${alert.previousCost} → ${alert.newCost} (${alert.changePercent} %)`,
          )
          .join("; "),
      });
    }
    return report;
  }

  /**
   * Refresh stock and costs of the variants mapped to a supplier.
   *
   * @param id The supplier; the active one by default.
   * @returns Whether it is the active supplier, and the products updated with their previous cost.
   * @throws {SupplierError} If the supplier cannot be read.
   */
  async syncCatalog(id?: string): Promise<{
    isActive: boolean;
    updates: { variantId: string; previousCost: number; cost: number; stock: number | null }[];
  }> {
    const supplier = await this.suppliers.find(id);
    const gateway = this.suppliers.gateway(supplier);
    if (!gateway.capabilities().catalog) return { isActive: supplier.is_active, updates: [] };
    const [catalog, products] = await Promise.all([
      gateway.fetchCatalog(),
      this.supply.listSupplierProducts({ supplier_id: supplier.id }),
    ]);
    const bySku = new Map(catalog.map((item) => [item.supplierSku, item]));
    const syncedAt = new Date();
    const updates = products.map((product) => {
      const item = bySku.get(product.supplier_sku);
      const previousCost = Number(product.unit_cost);
      return {
        variantId: product.variant_id,
        previousCost,
        cost: item?.unitCost.amount ?? previousCost,
        // A product the supplier no longer lists cannot be shipped.
        stock: item ? (item.stock ?? null) : 0,
        values: {
          id: product.id,
          unit_cost: item?.unitCost.amount ?? previousCost,
          currency_code: item?.unitCost.currencyCode ?? product.currency_code,
          stock_qty: item ? (item.stock ?? null) : 0,
          synced_at: syncedAt,
        },
      };
    });
    if (updates.length > 0) {
      await this.supply.updateSupplierProducts(updates.map((update) => update.values));
    }
    return {
      isActive: supplier.is_active,
      updates: updates.map(({ values: _values, ...update }) => update),
    };
  }
}
