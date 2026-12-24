import type { StoreConfig } from "@moduler/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { SyncReport } from "../../modules/supply/types";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { SupplierGatewayRegistry } from "./gateway-registry";

/** Copies the supplier's rates, stock and costs, so that checkout never depends on it. */
export class SupplierSync {
  /**
   * @param supply The local copy.
   * @param gateways The adapters.
   * @param alerts The operator alerts.
   * @param config The store config.
   */
  constructor(
    private readonly supply: SupplyModuleService,
    private readonly gateways: Pick<SupplierGatewayRegistry, "forKey">,
    private readonly alerts: Pick<OperatorAlerts, "raise">,
    private readonly config: Pick<StoreConfig, "supplier" | "shipping">,
  ) {}

  /**
   * Get the store's supplier, created on first use.
   *
   * @returns The supplier's id.
   */
  async ensureSupplier(): Promise<string> {
    const { adapterKey, name, shipFromCountry } = this.config.supplier;
    const [existing] = await this.supply.listSuppliers({ adapter_key: adapterKey });
    if (existing) return existing.id;
    const others = await this.supply.listSuppliers({ is_active: true });
    if (others.length > 0) {
      await this.supply.updateSuppliers(others.map(({ id }) => ({ id, is_active: false })));
    }
    const created = await this.supply.createSuppliers({
      name,
      adapter_key: adapterKey,
      ship_from_country: shipFromCountry,
    });
    return created.id;
  }

  /**
   * Refresh the shipping methods and rates.
   *
   * @returns What was stored, and the changes above the alert threshold.
   * @throws {SupplierError} If the supplier cannot be read; the previous rates are kept.
   */
  async syncRates(): Promise<SyncReport> {
    const supplierId = await this.ensureSupplier();
    const gateway = this.gateways.forKey(this.config.supplier.adapterKey);
    const [methods, rates] = await Promise.all([
      gateway.listShippingMethods(),
      gateway.fetchShippingRates(),
    ]);
    const report = await this.supply.replaceShippingRates(
      supplierId,
      { methods, rates },
      this.config.shipping.rateChangeAlertPercent,
    );
    if (report.alerts.length > 0) {
      await this.alerts.raise({
        title: "Supplier shipping rates changed",
        description: report.alerts
          .slice(0, 10)
          .map(
            (alert) =>
              `${alert.methodCode} ${alert.countryCode} from ${alert.weightFromG} g: ${alert.previousCost} to ${alert.newCost} (${alert.changePercent} %)`,
          )
          .join("; "),
      });
    }
    return report;
  }

  /**
   * Refresh stock and costs of the mapped variants.
   *
   * @returns The products updated, with their previous cost.
   * @throws {SupplierError} If the supplier cannot be read.
   */
  async syncCatalog(): Promise<
    { variantId: string; previousCost: number; cost: number; stock: number | null }[]
  > {
    const gateway = this.gateways.forKey(this.config.supplier.adapterKey);
    if (!gateway.capabilities().catalog) return [];
    const supplierId = await this.ensureSupplier();
    const [catalog, products] = await Promise.all([
      gateway.fetchCatalog(),
      this.supply.listSupplierProducts({ supplier_id: supplierId }),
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
    return updates.map(({ values: _values, ...update }) => update);
  }
}
