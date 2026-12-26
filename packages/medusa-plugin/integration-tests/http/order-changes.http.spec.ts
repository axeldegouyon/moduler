import { medusaIntegrationTestRunner } from "@medusajs/test-utils";
import catalog from "../app/catalog.json";
import { adminHeaders, APP, eventually, getRuntime, seedStore, Shopper, TEST_ENV } from "./helpers";

medusaIntegrationTestRunner({
  cwd: APP,
  medusaConfigFile: APP,
  env: TEST_ENV,
  testSuite: ({ api, getContainer }) => {
    let shopper: Shopper;
    beforeEach(async () => {
      const { publishableKey } = await seedStore(getContainer(), catalog);
      shopper = new Shopper(api, publishableKey);
    });

    const buyRouted = async (items = [{ sku: "MUG", quantity: 2 }], options?: object) => {
      const { lifecycle, supply } = await getRuntime(getContainer());
      const order = await shopper.buy(items, options);
      await lifecycle.captureAndRoute(order.id);
      const [supplierOrder] = await supply.listSupplierOrders({ order_id: order.id });
      return { order, ref: supplierOrder.supplier_ref!, supplierOrderId: supplierOrder.id };
    };
    const reach = async (ref: string, supplierStatus: string) => {
      const { sandbox } = globalThis as unknown as {
        sandbox: import("@modulerjs/supplier-testkit").SandboxSupplierAdapter;
      };
      sandbox.setStatus(ref, supplierStatus);
      const { status, suppliers } = await getRuntime(getContainer());
      await status.onSupplierUpdate((await suppliers.active()).id, ref);
    };
    const refunded = async (orderId: string) =>
      (await (await getRuntime(getContainer())).orders.read(orderId))!.payments
        .flatMap((payment) => payment.refunds)
        .reduce((sum, refund) => sum + refund.amount, 0);
    const openWithdrawal = async (order_number: number) =>
      (
        await shopper.post("/store/moduler/withdrawals/lookup", {
          order_number,
          email: "shopper@example.com",
        })
      ).data.withdrawal;

    it("cancels and refunds an order withdrawn before dispatch", async () => {
      const { order, supplierOrderId } = await buyRouted();
      const { supply, eventStore, customerOrders, orders } = await getRuntime(getContainer());
      const { token, open, items } = await openWithdrawal(order.display_id);
      expect(open).toBe(true);
      expect(items).toHaveLength(1);
      const body = { token, name: "Sample Customer", email: "shopper@example.com" };
      expect((await shopper.post("/store/moduler/withdrawals", body)).status).toBe(201);
      expect((await supply.retrieveSupplierOrder(supplierOrderId)).stage).toBe("CANCELLED");
      expect(await refunded(order.id)).toBe(order.total);
      // The emails and the account still show what was ordered.
      expect((await orders.read(order.id))!.total).toBe(order.total);
      expect(await customerOrders.listWithdrawalStatements({})).toHaveLength(1);
      expect(await eventStore.listEventOutboxes({ name: "order.withdrawn" })).toHaveLength(1);
      await eventually(
        async () => (await eventStore.listEventOutboxes({ name: "order.refunded" })).length === 1,
      );
      expect((await shopper.post("/store/moduler/withdrawals", body)).status).toBe(400);
    });

    it("returns a delivered order, then refunds it on receipt", async () => {
      const { order, ref } = await buyRouted();
      await reach(ref, "delivered");
      const { token } = await openWithdrawal(order.display_id);
      await shopper.post("/store/moduler/withdrawals", {
        token,
        name: "Sample Customer",
        email: "shopper@example.com",
      });
      expect(await refunded(order.id)).toBe(0);
      const { data } = await getContainer()
        .resolve("query")
        .graph({
          entity: "return",
          fields: ["id", "status", "metadata", "items.item_id", "items.quantity"],
          filters: { order_id: order.id } as never,
        });
      expect(data[0].metadata!.instructions).toContain("sandbox carrier");

      const { config } = await adminHeaders(getContainer());
      const returnId = data[0].id;
      await api.post(`/admin/returns/${returnId}/receive`, {}, config);
      await api.post(
        `/admin/returns/${returnId}/receive-items`,
        { items: [{ id: data[0].items[0]!.item_id, quantity: 2 }] },
        config,
      );
      const confirmed = await api.post(`/admin/returns/${returnId}/receive/confirm`, {}, config);
      expect(confirmed.status).toBe(200);
      expect(await eventually(() => refunded(order.id))).toBe(order.total);
    });

    it("cancels at the supplier when an operator cancels in the admin", async () => {
      const { order, supplierOrderId } = await buyRouted();
      const { config } = await adminHeaders(getContainer());
      expect((await api.post(`/admin/orders/${order.id}/cancel`, {}, config)).status).toBe(200);
      const { supply } = await getRuntime(getContainer());
      await eventually(
        async () => (await supply.retrieveSupplierOrder(supplierOrderId)).stage === "CANCELLED",
      );
    });
  },
});
