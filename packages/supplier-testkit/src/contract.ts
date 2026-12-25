import assert from "node:assert/strict";
import {
  countryCodeSchema,
  currencyCodeSchema,
  FULFILMENT_STAGES,
  type SupplierGateway,
  type SupplierOrderRequest,
} from "@modulerjs/config";

export interface SignedCallback {
  rawBody: string;
  headers: Record<string, string>;
}

/** What an adapter's tests provide so that the contract can exercise it. */
export interface SupplierHarness {
  gateway: SupplierGateway;
  /** An order the supplier accepts; the contract sets the idempotency key. */
  orderRequest: Omit<SupplierOrderRequest, "idempotencyKey">;
  /** Make the supplier report a raw status for an order. */
  setSupplierStatus(ref: string, status: string): Promise<void>;
  /** Count the orders the supplier really holds. */
  countOrders(): Promise<number>;
  /** Build a callback as the supplier signs it; required when callbacks are supported. */
  signCallback?(ref: string): SignedCallback;
}

export interface ContractCase {
  name: string;
  run(): Promise<void>;
}

/**
 * List the checks every supplier adapter must pass. Each case builds its own harness, so
 * the cases can be registered in any test runner:
 *
 *     for (const { name, run } of supplierContract(createHarness)) it(name, run);
 *
 * @param createHarness Builds a fresh adapter and its supplier double or fixtures.
 * @returns The cases, each failing with an assertion error.
 */
export function supplierContract(
  createHarness: () => Promise<SupplierHarness> | SupplierHarness,
): ContractCase[] {
  const contract = (name: string, check: (harness: SupplierHarness) => Promise<void>) => ({
    name,
    run: async () => check(await createHarness()),
  });

  return [
    contract("declares every capability", async ({ gateway }) => {
      const capabilities = gateway.capabilities();
      for (const key of ["cancel", "returns", "tracking", "catalog", "callbacks"] as const) {
        assert.equal(typeof capabilities[key], "boolean", `capability ${key} is not declared`);
      }
    }),

    contract("places an order once per idempotency key", async (harness) => {
      const request = { ...harness.orderRequest, idempotencyKey: "contract-1" };
      const before = await harness.countOrders();
      const first = await harness.gateway.placeOrder(request);
      const retry = await harness.gateway.placeOrder(request);
      assert.ok(first.ref, "the supplier reference is empty");
      assert.equal(retry.ref, first.ref);
      assert.equal(await harness.countOrders(), before + 1);
      const other = await harness.gateway.placeOrder({ ...request, idempotencyKey: "contract-2" });
      assert.notEqual(other.ref, first.ref);
    }),

    contract("maps a new order to a stage or a hold", async ({ gateway, orderRequest }) => {
      const { ref } = await gateway.placeOrder({ ...orderRequest, idempotencyKey: "contract-1" });
      const snapshot = await gateway.getOrderSnapshot(ref);
      assert.ok(snapshot.supplierStatus, "the raw status is empty");
      assert.ok(snapshot.onHold || snapshot.stage, "the snapshot has neither stage nor hold");
      if (snapshot.stage) assert.ok(FULFILMENT_STAGES.includes(snapshot.stage));
    }),

    contract("maps an unknown supplier status to a hold", async (harness) => {
      const { ref } = await harness.gateway.placeOrder({
        ...harness.orderRequest,
        idempotencyKey: "contract-1",
      });
      await harness.setSupplierStatus(ref, "status-that-does-not-exist");
      const snapshot = await harness.gateway.getOrderSnapshot(ref);
      assert.equal(snapshot.onHold, true);
      assert.equal(snapshot.stage, undefined);
      assert.ok(snapshot.holdReason, "a hold needs a reason for the operator");
    }),

    contract("returns methods and rates in Moduler's format", async ({ gateway }) => {
      const methods = await gateway.listShippingMethods();
      const rates = await gateway.fetchShippingRates();
      assert.ok(methods.length > 0 && rates.length > 0);
      const codes = new Set(methods.map((method) => method.code));
      assert.equal(codes.size, methods.length, "a method code is repeated");
      for (const rate of rates) {
        assert.ok(codes.has(rate.methodCode), `unknown method ${rate.methodCode}`);
        assert.ok(countryCodeSchema.safeParse(rate.countryCode).success);
        assert.ok(currencyCodeSchema.safeParse(rate.cost.currencyCode).success);
        assert.ok(Number.isFinite(rate.cost.amount) && rate.cost.amount >= 0);
        assert.ok(Number.isInteger(rate.weightFromG) && Number.isInteger(rate.weightToG));
        assert.ok(rate.weightFromG >= 0 && rate.weightFromG < rate.weightToG);
        for (const days of [rate.handlingDays, rate.transitDays]) {
          assert.ok(Number.isInteger(days.min) && Number.isInteger(days.max));
          assert.ok(days.min >= 0 && days.min <= days.max);
        }
      }
      const bands = [...rates].sort(
        (a, b) =>
          a.methodCode.localeCompare(b.methodCode) ||
          a.countryCode.localeCompare(b.countryCode) ||
          a.weightFromG - b.weightFromG,
      );
      bands.forEach((band, index) => {
        const next = bands[index + 1];
        if (next?.methodCode !== band.methodCode || next.countryCode !== band.countryCode) return;
        assert.ok(next.weightFromG >= band.weightToG, "two weight bands overlap");
      });
    }),

    contract("cancels an order when it says it can", async ({ gateway, orderRequest }) => {
      if (!gateway.capabilities().cancel) return;
      const { ref } = await gateway.placeOrder({ ...orderRequest, idempotencyKey: "contract-1" });
      await gateway.cancelOrder(ref);
      assert.equal((await gateway.getOrderSnapshot(ref)).stage, "CANCELLED");
    }),

    contract("creates a return when it says it can", async ({ gateway, orderRequest }) => {
      if (!gateway.capabilities().returns) return;
      const { ref } = await gateway.placeOrder({ ...orderRequest, idempotencyKey: "contract-1" });
      const { returnRef } = await gateway.createReturn(ref, orderRequest.lines);
      assert.ok(returnRef, "the return reference is empty");
    }),

    contract("returns its catalog when it says it can", async ({ gateway }) => {
      if (!gateway.capabilities().catalog) return;
      const catalog = await gateway.fetchCatalog();
      assert.ok(catalog.length > 0);
      assert.equal(new Set(catalog.map((item) => item.supplierSku)).size, catalog.length);
      for (const { unitCost, stock } of catalog) {
        assert.ok(unitCost.amount >= 0);
        assert.ok(currencyCodeSchema.safeParse(unitCost.currencyCode).success);
        if (stock !== undefined) assert.ok(Number.isInteger(stock) && stock >= 0);
      }
    }),

    contract("accepts only callbacks signed by the supplier", async (harness) => {
      const { gateway } = harness;
      if (!gateway.capabilities().callbacks) {
        assert.equal(gateway.verifyCallback("{}", {}), null);
        return;
      }
      assert.ok(harness.signCallback, "the harness must sign a callback");
      const { ref } = await gateway.placeOrder({
        ...harness.orderRequest,
        idempotencyKey: "contract-1",
      });
      const { rawBody, headers } = harness.signCallback(ref);
      const callback = gateway.verifyCallback(rawBody, headers);
      assert.equal(callback?.supplierRef, ref);
      assert.ok(callback.externalEventId, "the event id is empty");
      assert.equal(gateway.verifyCallback(rawBody, {}), null, "accepted without a signature");
      assert.equal(gateway.verifyCallback(`${rawBody} `, headers), null, "accepted when altered");
    }),
  ];
}
