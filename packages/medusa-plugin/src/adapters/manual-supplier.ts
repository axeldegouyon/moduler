import {
  type ShippingMethodSpec,
  type ShippingRateSpec,
  type SupplierCallback,
  type SupplierCapabilities,
  type SupplierCatalogItem,
  SupplierError,
  type SupplierGateway,
  type SupplierOrderSnapshot,
} from "@modulerjs/config";

/**
 * Supplier without an API: every order goes to the operator's queue. Its rates come from
 * the store's own table, since there is nothing to fetch them from.
 */
export class ManualSupplierAdapter implements SupplierGateway {
  /** @param table The methods and rates the store agreed with its supplier. */
  constructor(
    private readonly table: { methods: ShippingMethodSpec[]; rates: ShippingRateSpec[] } = {
      methods: [],
      rates: [],
    },
  ) {}

  /** @inheritdoc */
  capabilities(): SupplierCapabilities {
    return { cancel: false, returns: false, tracking: false, catalog: false, callbacks: false };
  }

  /** @inheritdoc */
  async placeOrder(): Promise<{ ref: string }> {
    throw new SupplierError("Orders are placed by hand", false);
  }

  /** @inheritdoc */
  async cancelOrder(): Promise<void> {
    throw new SupplierError("Orders are cancelled by hand", false);
  }

  /** @inheritdoc */
  async getOrderSnapshot(): Promise<SupplierOrderSnapshot> {
    throw new SupplierError("Progress is entered by hand", false);
  }

  /** @inheritdoc */
  async createReturn(): Promise<{ returnRef: string }> {
    throw new SupplierError("Returns are opened by hand", false);
  }

  /** @inheritdoc */
  async fetchCatalog(): Promise<SupplierCatalogItem[]> {
    throw new SupplierError("The catalog is edited by hand", false);
  }

  /** @inheritdoc */
  async listShippingMethods(): Promise<ShippingMethodSpec[]> {
    return this.table.methods;
  }

  /** @inheritdoc */
  async fetchShippingRates(): Promise<ShippingRateSpec[]> {
    return this.table.rates;
  }

  /** @inheritdoc */
  verifyCallback(): SupplierCallback | null {
    return null;
  }
}
