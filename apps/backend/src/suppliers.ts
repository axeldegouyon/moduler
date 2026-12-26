import type { SupplierConnector } from "@modulerjs/config";
import { SandboxSupplierAdapter } from "@modulerjs/module-supplier-sandbox";
import catalog from "@store/demo/catalog.json";

/**
 * How this store can talk to its suppliers, by name. The suppliers themselves are added in the
 * admin, where each one chooses its connector.
 *
 * A real one creates an adapter that implements `SupplierGateway` and passes the contract tests
 * of `@modulerjs/testkit-supplier`. Its `secrets` are the variables of `.env` that hold its keys,
 * and its `settings` what the admin asks about the account. "manual" is built in: orders wait
 * for an operator.
 */
export const supplierConnectors: Readonly<Record<string, SupplierConnector>> = {
  /**
   * Simulates a supplier, for development only: its orders move on by themselves, in the
   * memory of one process. A restart forgets them, and a separate worker does not share them.
   */
  sandbox: {
    create: ({ config }) =>
      new SandboxSupplierAdapter({
        callbackSecret: process.env.SANDBOX_CALLBACK_SECRET ?? "sandbox",
        countries: config.regions.flatMap((region) => region.countries),
        catalog: catalog.products.flatMap((product) =>
          product.variants.flatMap((variant) =>
            "supplier" in variant && variant.supplier
              ? {
                  supplierSku: variant.supplier.sku,
                  unitCost: {
                    amount: variant.supplier.unitCost,
                    currencyCode: variant.supplier.currency,
                  },
                  stock: 100,
                }
              : [],
          ),
        ),
      }),
  },
};
