import { MedusaError } from "@medusajs/framework/utils";
import type SupplyModuleService from "../../modules/supply/service";
import type { SupplierRecord } from "../../modules/supply/service";
import type { CatalogSync } from "./catalog-sync";
import type { ConnectorView, SupplierGatewayRegistry } from "./gateway-registry";
import type { SupplierSync } from "./supplier-sync";

/** What an operator says about a supplier. */
export interface SupplierInput {
  name: string;
  ship_from_country: string;
  settings: Record<string, unknown>;
}

interface Dependencies {
  supply: SupplyModuleService;
  gateways: Pick<SupplierGatewayRegistry, "list" | "check" | "missingSecrets">;
  sync: Pick<SupplierSync, "syncRates" | "syncCatalog">;
  catalog: Pick<CatalogSync, "restoreStock" | "checkMargins">;
  /** Creates the shipping options of the active supplier's methods. */
  offerShipping: () => Promise<void>;
}

/** Longest list of variants quoted in a message. */
const MAX_NAMED = 10;

/** What operators do with the suppliers of the store. */
export class SupplierDesk {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Describe the suppliers, and the connectors a new one can use.
   *
   * @returns The active supplier first, then the others by name.
   */
  async list(): Promise<{
    suppliers: (SupplierRecord & { missing_secrets: string[] })[];
    connectors: ConnectorView[];
  }> {
    const { supply, gateways } = this.deps;
    const suppliers = await supply.listSuppliers({}, { order: { name: "ASC" } });
    return {
      suppliers: suppliers
        .map((supplier) => ({
          ...supplier,
          missing_secrets: gateways.missingSecrets(supplier.adapter_key),
        }))
        .sort((a, b) => Number(b.is_active) - Number(a.is_active)),
      connectors: gateways.list(),
    };
  }

  /**
   * Add a supplier. It receives no order until it is activated.
   *
   * @param input What the operator typed in, and the connector.
   * @returns The supplier.
   * @throws {MedusaError} If the connector is not installed or refuses a setting.
   */
  async create(input: SupplierInput & { adapter_key: string }): Promise<SupplierRecord> {
    const { supply, gateways } = this.deps;
    return supply.createSuppliers({
      ...input,
      settings: gateways.check(input.adapter_key, input.settings),
    });
  }

  /**
   * Change a supplier. Its connector stays: the orders it has could not be followed with
   * another one.
   *
   * @param id The supplier.
   * @param input What the operator typed in.
   * @returns The supplier.
   * @throws {MedusaError} If it does not exist, or its connector refuses a setting.
   */
  async update(id: string, input: SupplierInput): Promise<SupplierRecord> {
    const { supply, gateways } = this.deps;
    const { adapter_key } = await supply.retrieveSupplier(id);
    return supply.updateSuppliers({
      id,
      ...input,
      settings: gateways.check(adapter_key, input.settings),
    });
  }

  /**
   * Send the next orders to a supplier. Nothing changes until it can deliver everything the
   * current one does; the orders already sent stay where they are.
   *
   * @param id The supplier.
   * @throws {MedusaError} If one of its keys or a product is missing.
   * @throws {SupplierError} If its shipping rates or its catalog cannot be read.
   */
  async activate(id: string): Promise<void> {
    const { supply, gateways, sync, catalog, offerShipping } = this.deps;
    const supplier = await supply.retrieveSupplier(id);
    if (supplier.is_active) return;
    const missing = gateways.missingSecrets(supplier.adapter_key);
    if (missing.length > 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        `Add the keys of this supplier to the server first: ${missing.join(", ")}`,
      );
    }
    await this.assertHasProducts(id);
    await sync.syncRates(id);
    await sync.syncCatalog(id);
    await supply.activateSupplier(id);
    await offerShipping();
    await catalog.restoreStock();
    await catalog.checkMargins();
  }

  /**
   * Refuse a supplier that lacks a product the current one delivers: its orders would be paid,
   * then stay without a supplier.
   *
   * @param id The supplier.
   * @throws {MedusaError} If a product is missing; the message names it at the current supplier.
   */
  private async assertHasProducts(id: string): Promise<void> {
    const { supply } = this.deps;
    const [current, next] = await Promise.all([
      supply.listSupplierProducts({ supplier: { is_active: true } } as never, {
        take: null as never,
      }),
      supply.listSupplierProducts({ supplier_id: id }, { take: null as never }),
    ]);
    const known = new Set(next.map(({ variant_id }) => variant_id));
    const missing = current.filter(({ variant_id }) => !known.has(variant_id));
    if (missing.length === 0) return;
    const names = missing.slice(0, MAX_NAMED).map(({ supplier_sku }) => supplier_sku);
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      `Map these products to this supplier first (SKU at the current one): ${names.join(", ")}${
        missing.length > MAX_NAMED ? `, and ${missing.length - MAX_NAMED} more` : ""
      }`,
    );
  }
}
