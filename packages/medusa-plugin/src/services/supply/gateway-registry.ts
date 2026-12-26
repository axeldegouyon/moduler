import { MedusaError } from "@medusajs/framework/utils";
import {
  type BaseConfig,
  describeFields,
  type SchemaField,
  type SupplierConnector,
  SupplierError,
  type SupplierGateway,
} from "@modulerjs/config";
import { ManualSupplierAdapter } from "../../adapters/manual-supplier";
import type { SupplierRecord } from "../../modules/supply/service";

type Env = Readonly<Record<string, string | undefined>>;
type Account = Pick<SupplierRecord, "id" | "adapter_key" | "settings">;

/** A connector, as the admin shows it. */
export interface ConnectorView {
  key: string;
  /** What the operator types in about the account. */
  fields: SchemaField[];
  /** The environment variables of its keys. Their values never leave the server. */
  secrets: { name: string; is_set: boolean }[];
}

/**
 * The connectors a store installs, and the adapter of each supplier. It is kept while the
 * settings of the store change, because an adapter can hold a session with its supplier.
 */
export class SupplierGatewayRegistry {
  readonly #connectors: Readonly<Record<string, SupplierConnector>>;
  readonly #gateways = new Map<string, { account: string; gateway: SupplierGateway }>();

  /**
   * @param connectors The connectors the store installs, by name.
   * @param config The store.
   * @param env Where the keys of the suppliers are.
   */
  constructor(
    connectors: Readonly<Record<string, SupplierConnector>>,
    private readonly config: BaseConfig,
    private readonly env: Env,
  ) {
    this.#connectors = { manual: { create: () => new ManualSupplierAdapter() }, ...connectors };
  }

  /** @returns The connectors, by name. */
  list(): ConnectorView[] {
    return Object.entries(this.#connectors).map(([key, { settings, secrets = [] }]) => ({
      key,
      fields: settings ? describeFields(settings) : [],
      secrets: secrets.map((name) => ({ name, is_set: Boolean(this.env[name]?.trim()) })),
    }));
  }

  /**
   * Check what an operator says about an account.
   *
   * @param key The connector.
   * @param settings The settings of the account.
   * @returns The settings, with the defaults of the connector.
   * @throws {MedusaError} If the connector is not installed or refuses a setting.
   */
  check(key: string, settings: unknown): Record<string, unknown> {
    const connector = this.#find(key);
    if (!connector) {
      throw new MedusaError(MedusaError.Types.INVALID_DATA, `No connector "${key}" is installed`);
    }
    if (!connector.settings) return {};
    const result = connector.settings.safeParse(settings);
    if (result.success) return result.data;
    const problems = result.error.issues.map(
      ({ path, message }) => `${path.join(".") || "settings"}: ${message}`,
    );
    throw new MedusaError(MedusaError.Types.INVALID_DATA, problems.join("; "));
  }

  /** @param key A connector. @returns The variables of its keys that are not set. */
  missingSecrets(key: string): string[] {
    return (this.#find(key)?.secrets ?? []).filter((name) => !this.env[name]?.trim());
  }

  /**
   * Get the adapter of a supplier, built once for each version of its account.
   *
   * @param supplier The supplier.
   * @returns The adapter.
   * @throws {SupplierError} If its connector is not installed, or lacks a key. Orders then wait
   *   for an operator, like with a supplier that does not answer.
   */
  of(supplier: Account): SupplierGateway {
    const { id, adapter_key: key, settings } = supplier;
    const account = JSON.stringify([key, settings]);
    const known = this.#gateways.get(id);
    if (known?.account === account) return known.gateway;
    const connector = this.#find(key);
    if (!connector) throw new SupplierError(`The connector "${key}" is not installed`);
    const missing = this.missingSecrets(key);
    if (missing.length > 0) {
      throw new SupplierError(`The supplier has no key: ${missing.join(", ")} is not set`);
    }
    const gateway = connector.create({
      config: this.config,
      env: this.env,
      settings: this.check(key, settings),
    });
    this.#gateways.set(id, { account, gateway });
    return gateway;
  }

  /** @param key A name that may come from a request. @returns The connector, if installed. */
  #find(key: string): SupplierConnector | undefined {
    return Object.hasOwn(this.#connectors, key) ? this.#connectors[key] : undefined;
  }
}
