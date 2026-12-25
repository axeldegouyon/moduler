import type { AdapterContext, SupplierGateway, SupplierGatewayFactory } from "@modulerjs/config";
import { ManualSupplierAdapter } from "../../adapters/manual-supplier";
import { chooseAdapter } from "../../lib/adapters";

/** Gives the adapter a store chose in its config. */
export class SupplierGatewayRegistry {
  readonly #gateways = new Map<string, SupplierGateway>();
  readonly #factories: Readonly<Record<string, SupplierGatewayFactory>>;

  /**
   * @param factories The adapters the store installed, by adapter key.
   * @param context The store config and the secrets it names.
   */
  constructor(
    factories: Readonly<Record<string, SupplierGatewayFactory>>,
    private readonly context: AdapterContext,
  ) {
    this.#factories = { manual: () => new ManualSupplierAdapter(), ...factories };
  }

  /**
   * Get an adapter, built once.
   *
   * @param adapterKey The key in the store config.
   * @returns The adapter.
   * @throws {Error} If no adapter is installed under this key.
   */
  forKey(adapterKey: string): SupplierGateway {
    const known = this.#gateways.get(adapterKey);
    if (known) return known;
    const factory = chooseAdapter("supplier.adapterKey", adapterKey, this.#factories);
    const gateway = factory(this.context);
    this.#gateways.set(adapterKey, gateway);
    return gateway;
  }
}
