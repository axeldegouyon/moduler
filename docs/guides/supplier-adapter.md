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

## 3. Install its connector

A connector says how to create the adapter, and what it needs. In `apps/backend/src/suppliers.ts`:

```ts
import { defineSupplierConnector, z } from "@modulerjs/config";

export const supplierConnectors = {
  sample: defineSupplierConnector({
    secrets: ["SAMPLE_API_KEY"],
    settings: z.strictObject({ account: z.string() }),
    create: ({ env, settings }) =>
      new SampleSupplier({ account: settings.account, apiKey: env.SAMPLE_API_KEY! }),
  }),
};
```

| Key | Use |
|---|---|
| `secrets` | The variables of `.env` that hold its keys. The admin says which ones are missing, never their values |
| `settings` | What the admin asks about the account. It is saved in the database: put no secret there |
| `create` | Builds the adapter of one supplier |

Add the keys to `.env`, to `.env.example` without their value, and to `x-backend` in `compose.yaml`, then deploy.

Callbacks of the supplier go to `https://<admin address>/hooks/moduler/supplier`. Without callbacks, orders are read every two hours.

## 4. Add the supplier

In the admin, under **Store operations**:

1. In **Suppliers**, add the supplier: its connector, its name, the country it ships from and its account. It gets no order yet.
2. In **Store operations**, choose it in the list, then map the products: each variant needs the supplier's SKU and cost, by hand or from a CSV. A catalog file maps them to the active supplier.
3. Back in **Suppliers**, activate it. The store reads its shipping rates and its stock first. Nothing changes when a key, a rate or a product of the current supplier is missing.

A delivery method without a rate for a country and a weight is not offered.

### Change supplier

One supplier is active at a time, and it gets every new order. Orders already sent stay with the supplier that has them, and are followed until they are delivered: keep its connector and its keys until then.

Activate the new one at a quiet moment. A customer who is paying may have chosen a shipping method that the new supplier does not have: that order then waits for an operator, who gets an alert.

The connector of a supplier never changes. To use another one, add another supplier.

### Place orders by hand

With the connector `manual`, every order waits in the admin for an operator. Give it the shipping rates you agreed with the supplier, or it cannot be activated:

```ts
import { ManualSupplierAdapter } from "@modulerjs/medusa-plugin/adapters/manual-supplier";

// in supplierConnectors
manual: defineSupplierConnector({
  create: () => new ManualSupplierAdapter({ methods: [/* … */], rates: [/* … */] }),
}),
```

The methods and the rates have the format of `listShippingMethods` and `fetchShippingRates`.
