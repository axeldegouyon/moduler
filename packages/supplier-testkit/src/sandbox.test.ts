import type { SupplierCapabilities } from "@modulerjs/config";
import { describe, expect, it } from "vitest";
import { supplierContract, type SupplierHarness } from "./contract.js";
import { SandboxSupplierAdapter } from "./sandbox.js";

const orderRequest = {
  reference: "1001",
  shippingMethodCode: "STANDARD",
  recipient: {
    firstName: "Sample",
    lastName: "Customer",
    address1: "1 Sample Street",
    postalCode: "75001",
    city: "Paris",
    countryCode: "fr",
  },
  lines: [{ supplierSku: "SKU-1", quantity: 1 }],
};
const catalog = [{ supplierSku: "SKU-1", unitCost: { amount: 3, currencyCode: "eur" }, stock: 5 }];

const createSandbox = (now?: () => Date, capabilities?: Partial<SupplierCapabilities>) =>
  new SandboxSupplierAdapter({ callbackSecret: "test-secret", catalog, now, capabilities });

const harness = (capabilities?: Partial<SupplierCapabilities>) => (): SupplierHarness => {
  const gateway = createSandbox(undefined, capabilities);
  return {
    gateway,
    orderRequest,
    setSupplierStatus: async (ref, status) => gateway.setStatus(ref, status),
    countOrders: async () => gateway.orderCount,
    signCallback: (ref) => gateway.signCallback(ref),
  };
};

describe("sandbox adapter contract", () => {
  for (const { name, run } of supplierContract(harness())) it(name, run);
});

describe("sandbox adapter contract, without optional capabilities", () => {
  const none = { cancel: false, returns: false, catalog: false, callbacks: false };
  for (const { name, run } of supplierContract(harness(none))) it(name, run);
});

describe("contract suite", () => {
  it("fails an adapter that duplicates orders on retry", async () => {
    const broken = () => {
      const base = harness()();
      const place = base.gateway.placeOrder.bind(base.gateway);
      base.gateway.placeOrder = (request) =>
        place({ ...request, idempotencyKey: crypto.randomUUID() });
      return base;
    };
    const check = supplierContract(broken).find(({ name }) => name.includes("idempotency"));
    await expect(check!.run()).rejects.toThrow();
  });
});

describe("sandbox behaviour", () => {
  it("advances an order on its schedule", async () => {
    let now = new Date("2026-01-05T10:00:00Z");
    const sandbox = createSandbox(() => now);
    const { ref } = await sandbox.placeOrder({ ...orderRequest, idempotencyKey: "a" });
    const stageAfter = async (minutes: number) => {
      now = new Date(Date.parse("2026-01-05T10:00:00Z") + minutes * 60_000);
      return (await sandbox.getOrderSnapshot(ref)).stage;
    };
    expect(await stageAfter(0)).toBe("RECEIVED");
    expect(await stageAfter(3)).toBe("PREPARING");
    expect(await stageAfter(6)).toBe("SHIPPED");
    expect(await stageAfter(11)).toBe("DELIVERED");
  });

  it("fails on demand, then recovers without duplicating the order", async () => {
    const sandbox = createSandbox();
    sandbox.failNext(2);
    const request = { ...orderRequest, idempotencyKey: "a" };
    await expect(sandbox.placeOrder(request)).rejects.toMatchObject({ retryable: true });
    await expect(sandbox.placeOrder(request)).rejects.toThrow("unavailable");
    await sandbox.placeOrder(request);
    expect(sandbox.orderCount).toBe(1);
  });

  it("refuses an unknown SKU for good", async () => {
    const lines = [{ supplierSku: "NOPE", quantity: 1 }];
    await expect(
      createSandbox().placeOrder({ ...orderRequest, lines, idempotencyKey: "a" }),
    ).rejects.toMatchObject({ retryable: false });
  });
});
