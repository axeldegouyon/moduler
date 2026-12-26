import { MedusaError } from "@medusajs/framework/utils";
import { SupplierError, type SupplierGateway } from "@modulerjs/config";
import type SupplyModuleService from "../../modules/supply/service";
import type { SupplierRecord } from "../../modules/supply/service";
import type { SupplierGatewayRegistry } from "./gateway-registry";

/** The connector of the simulated supplier, which a new store starts with when it has it. */
const SANDBOX = "sandbox";

/** Finds which supplier has an order, and which one gets the next. */
export class Suppliers {
  /** @param supply The suppliers. @param gateways Their adapters. */
  constructor(
    private readonly supply: SupplyModuleService,
    private readonly gateways: Pick<SupplierGatewayRegistry, "of" | "list">,
  ) {}

  /**
   * Get the supplier of the next orders.
   *
   * @returns The active supplier.
   * @throws {MedusaError} If the store has none yet.
   */
  async active(): Promise<SupplierRecord> {
    const [supplier] = await this.supply.listSuppliers({ is_active: true });
    if (supplier) return supplier;
    throw new MedusaError(MedusaError.Types.NOT_FOUND, "The store has no active supplier");
  }

  /**
   * Get the active supplier, and give a new store its first one.
   *
   * @returns The active supplier.
   */
  async ensureActive(): Promise<SupplierRecord> {
    const known = await this.supply.listSuppliers({}, { order: { created_at: "ASC" } });
    const active = known.find((supplier) => supplier.is_active);
    if (active) return active;
    const first = known[0] ?? (await this.supply.createSuppliers(this.first()));
    await this.supply.activateSupplier(first.id);
    return this.active();
  }

  /**
   * Find a supplier.
   *
   * @param id The supplier; the active one by default.
   * @returns The supplier.
   * @throws {MedusaError} If it does not exist.
   */
  async find(id?: string): Promise<SupplierRecord> {
    return id ? this.supply.retrieveSupplier(id) : this.active();
  }

  /**
   * Find who has an order. It stays with them when another supplier becomes the active one.
   *
   * @param supplierOrderId The supplier order.
   * @returns The supplier.
   */
  async ofOrder(supplierOrderId: string): Promise<SupplierRecord> {
    const order = await this.supply.retrieveSupplierOrder(supplierOrderId, {
      relations: ["shipping_method", "shipping_method.supplier"],
    });
    return order.shipping_method.supplier;
  }

  /**
   * @param supplier A supplier.
   * @returns Its adapter.
   * @throws {SupplierError} If its connector is not installed, or lacks a key.
   */
  gateway(supplier: SupplierRecord): SupplierGateway {
    return this.gateways.of(supplier);
  }

  /**
   * Tell whether a supplier can send callbacks. One that lacks a key cannot, because nothing
   * could verify them.
   *
   * @param supplier A supplier.
   * @returns False when its callbacks have to be refused.
   */
  canCall(supplier: SupplierRecord): boolean {
    try {
      return this.gateway(supplier).capabilities().callbacks;
    } catch (error) {
      if (error instanceof SupplierError) return false;
      throw error;
    }
  }

  /** @returns What the first supplier of a store is. */
  private first() {
    const hasSandbox = this.gateways.list().some(({ key }) => key === SANDBOX);
    return hasSandbox
      ? { name: "Simulated supplier", adapter_key: SANDBOX, ship_from_country: "fr" }
      : { name: "Supplier", adapter_key: "manual", ship_from_country: "fr" };
  }
}
