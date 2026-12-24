import type { SupplierGateway, SupplierGatewayFactory } from "@moduler/config";
import { ManualSupplierAdapter } from "../../adapters/manual-supplier";

/** Gives the adapter a store chose in its config. */
export class SupplierGatewayRegistry {
  readonly #gateways = new Map<string, SupplierGateway>();
  readonly #factories: Readonly<Record<string, SupplierGatewayFactory>>;

  /**
   * @param factories The adapters the store installed, by adapter key.
   * @param env Where adapters read their credentials.
   */
  constructor(
    factories: Readonly<Record<string, SupplierGatewayFactory>>,
    private readonly env: Readonly<Record<string, string | undefined>>,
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
    if (!Object.hasOwn(this.#factories, adapterKey)) {
      throw new Error(
        `supplier.adapterKey: no adapter "${adapterKey}" is installed; found ${Object.keys(
          this.#factories,
        ).join(", ")}`,
      );
    }
    const gateway = this.#factories[adapterKey](this.env);
    this.#gateways.set(adapterKey, gateway);
    return gateway;
  }
}
