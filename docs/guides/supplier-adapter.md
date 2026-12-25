# Connect a supplier

A supplier is one class that implements `SupplierGateway` from `@modulerjs/config`. Checkout, the order pages and the admin stay as they are.

## 1. Write the adapter

Create a package, or a file in `apps/backend/src/`, that depends on `@modulerjs/config` only.

```ts
import { StatusMap, SupplierError, type SupplierGateway } from "@modulerjs/config";

const statuses = new StatusMap({
  NEW: { stage: "RECEIVED" },
  PACKING: { stage: "PREPARING" },
  SENT: { stage: "SHIPPED" },
  DONE: { stage: "DELIVERED" },
  BLOCKED: { hold: true },
});
```

| Rule | Why |
|---|---|
| `placeOrder` returns the first order when it receives the same `idempotencyKey` again | A retry never ships twice |
| `getOrderSnapshot` translates the status with a `StatusMap`; an unknown status becomes a hold | Customers never see a supplier's code |
| Rates have weights in grams, `weightFromG` included and `weightToG` excluded, and delays in working days | Checkout reads them as they are |
| `capabilities()` says what the supplier cannot do | Moduler never calls it, and asks an operator instead |
| `verifyCallback` compares the signature in constant time and returns `null` when it is wrong | A forged callback changes nothing |
| Throw `new SupplierError(message, false)` when the same request can never succeed | The order goes to the operator without two useless retries |
| No customer data in an error message | It is logged and sent in alerts |

Give every request a timeout. After three failures, an order goes to the manual queue and the operator is alerted.

## 2. Prove it

`@modulerjs/supplier-testkit` has the tests that every adapter must pass. Run them on recorded answers of the supplier, without any personal data.

```ts
import { supplierContract } from "@modulerjs/supplier-testkit";

describe("supplier contract", () => {
  for (const { name, run } of supplierContract(createHarness)) it(name, run);
});
```

`createHarness` returns the adapter, an order it accepts, and functions that change a status, count the orders and sign a callback. `SupplierHarness` describes them.

## 3. Install it

In `apps/backend/src/suppliers.ts`:

```ts
export const supplierAdapters = {
  sample: ({ config, env }) =>
    new SampleSupplier({ account: config.supplier.settings.account, apiKey: env.SAMPLE_API_KEY! }),
};
```

In `store/store.config.ts`:

```ts
supplier: {
  adapterKey: "sample",
  name: "Sample supplier",
  shipFromCountry: "fr",
  settings: { account: "12345" },
  credentialsEnv: ["SAMPLE_API_KEY"],
},
```

`settings` holds what the adapter needs and is not secret; `STORE_SUPPLIER_SETTINGS` replaces it, as JSON.

Add the secret to `.env`, to `.env.example` without its value, and to `x-backend` in `compose.yaml`. The backend does not start without it.

Callbacks of the supplier go to `https://<admin address>/hooks/moduler/supplier`. Without callbacks, orders are read every two hours.

## 4. Map the products

Each variant needs the supplier's SKU and cost, in the catalog file or in the admin under **Store operations**, by hand or from a CSV. Then start **Sync shipping rates** there: a delivery method without a rate for a country and a weight is not offered.
