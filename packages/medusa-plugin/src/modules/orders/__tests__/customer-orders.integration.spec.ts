import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { CUSTOMER_ORDERS_MODULE } from "..";
import * as models from "../models";
import type CustomerOrdersModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<CustomerOrdersModuleService>({
  moduleName: CUSTOMER_ORDERS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    describe("withdrawal", () => {
      const ordered = new Map([
        ["item_1", 2],
        ["item_2", 1],
      ]);
      const statement = (quantity: number, orderLineItemId = "item_1") => ({
        orderId: "order_1",
        customerName: "Sample Customer",
        confirmationEmail: "shopper@example.com",
        items: [{ orderLineItemId, quantity }],
      });

      it("accepts a partial withdrawal, then the rest", async () => {
        await service.submitWithdrawal(statement(1), ordered);
        await service.submitWithdrawal(statement(1), ordered);
        await expect(service.submitWithdrawal(statement(1), ordered)).rejects.toThrow("already");
      });

      it("stores a double click once", async () => {
        const results = await Promise.allSettled(
          [1, 2, 3].map(() => service.submitWithdrawal(statement(2), ordered)),
        );
        expect(results.filter((result) => result.status === "fulfilled")).toHaveLength(1);
      });

      it("refuses an item of another order and an empty statement", async () => {
        await expect(service.submitWithdrawal(statement(1, "other"), ordered)).rejects.toThrow();
        await expect(
          service.submitWithdrawal({ ...statement(1), items: [] }, ordered),
        ).rejects.toThrow();
        await expect(service.submitWithdrawal(statement(0), ordered)).rejects.toThrow();
      });
    });
  },
});
