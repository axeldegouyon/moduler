import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import type SupplyModuleService from "../../modules/supply/service";
import type { CatalogSync } from "./catalog-sync";
import type { Suppliers } from "./suppliers";

export interface SupplierProductInput {
  sku: string;
  supplier_sku: string;
  unit_cost: number;
  currency_code: string;
  stock: number | null;
}

/** Maps variants to supplier products by hand, for suppliers without a catalog API. */
export class SupplierProducts {
  /** @param container Medusa's container. @param supply The mapping. @param suppliers Finds the supplier. @param stock Updates what can be sold. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly supply: SupplyModuleService,
    private readonly suppliers: Pick<Suppliers, "find">,
    private readonly stock: Pick<CatalogSync, "setStock" | "checkMargins">,
  ) {}

  /**
   * Create or replace the mapping of variants.
   *
   * @param rows The variants, by SKU.
   * @param supplierId Who delivers them; the active supplier by default.
   * @returns How many were saved.
   * @throws {MedusaError} If a SKU is unknown; the message lists them and nothing is saved.
   */
  async save(rows: SupplierProductInput[], supplierId?: string): Promise<number> {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["id", "sku"],
      filters: { sku: rows.map((row) => row.sku) },
    });
    const ids = new Map(data.map((variant) => [variant.sku, variant.id]));
    const unknown = rows.filter((row) => !ids.has(row.sku)).map((row) => row.sku);
    if (unknown.length > 0) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, `Unknown SKUs: ${unknown.join(", ")}`);
    }
    const supplier = await this.suppliers.find(supplierId);
    const known = await this.supply.listSupplierProducts({
      supplier_id: supplier.id,
      variant_id: [...ids.values()],
    });
    for (const row of rows) {
      const variantId = ids.get(row.sku)!;
      const values = {
        supplier_sku: row.supplier_sku,
        unit_cost: row.unit_cost,
        currency_code: row.currency_code,
        stock_qty: row.stock,
        synced_at: new Date(),
      };
      const mapped = known.find((candidate) => candidate.variant_id === variantId);
      if (mapped) await this.supply.updateSupplierProducts({ id: mapped.id, ...values });
      else {
        await this.supply.createSupplierProducts({
          supplier_id: supplier.id,
          variant_id: variantId,
          ...values,
        });
      }
    }
    // The store sells what the active supplier has.
    if (!supplier.is_active) return rows.length;
    await this.stock.setStock(
      new Map(rows.flatMap((row) => (row.stock === null ? [] : [[ids.get(row.sku)!, row.stock]]))),
    );
    await this.stock.checkMargins([...ids.values()]);
    return rows.length;
  }
}
