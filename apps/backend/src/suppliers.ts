import type { SupplierConnector } from "@modulerjs/config";
import { SandboxSupplierAdapter } from "@modulerjs/module-supplier-sandbox";

/**
 * How this store can talk to its suppliers, by name. The suppliers themselves are added in the
 * admin, where each one chooses its connector.
 *
 * A real one creates an adapter that implements `SupplierGateway` and passes the contract tests
 * of `@modulerjs/supplier-testkit`. Its `secrets` are the variables of `.env` that hold its keys,
 * and its `settings` what the admin asks about the account. "manual" is built in: orders wait
 * for an operator.
 */
export const supplierConnectors: Readonly<Record<string, SupplierConnector>> = {
  /**
   * Simulates a supplier, for development only. It accepts every SKU, and its orders move on by
   * themselves, in the memory of one process: a restart forgets them, and a separate worker does
   * not share them.
   */
  sandbox: {
    create: ({ config }) =>
      new SandboxSupplierAdapter({
        callbackSecret: process.env.SANDBOX_CALLBACK_SECRET ?? "sandbox",
        countries: config.regions.flatMap((region) => region.countries),
      }),
  },
};
