import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { LOGS_MODULE } from "..";
import * as models from "../models";
import type LogsModuleService from "../service";
import { ActivityLog } from "../../../services/logs/activity-log";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<LogsModuleService>({
  moduleName: LOGS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const logger = { error: jest.fn() };
    let logs: ActivityLog;
    beforeEach(() => {
      logger.error.mockClear();
      logs = new ActivityLog(service, logger);
    });
    const change = (over = {}) =>
      logs.recordChange({
        actor_type: "user",
        actor_id: "user_1",
        actor_email: "owner@example.com",
        action: "products.update",
        resource_id: "prod_1",
        changes: ["title"],
        outcome: "DONE",
        ...over,
      });
    const signIn = (over = {}) =>
      logs.recordSignIn({ actor_type: "user", method: "PASSWORD", outcome: "FAILED", ...over });
    const page = { limit: 10, offset: 0 };

    it("finds a change by its author, its action, its object and its outcome", async () => {
      await change();
      await change({ action: "orders.cancel", resource_id: "order_9", outcome: "REFUSED" });
      const texts = ["OWNER@", "orders.cancel", "order_9"];
      const counts = await Promise.all(
        texts.map(async (text) => (await logs.findChanges({ ...page, text })).count),
      );
      expect(counts).toEqual([2, 1, 1]);
      expect((await logs.findChanges({ ...page, outcome: "REFUSED" })).rows).toMatchObject([
        { action: "orders.cancel", changes: ["title"] },
      ]);
      const tomorrow = new Date(Date.now() + 86_400_000);
      expect((await logs.findChanges({ ...page, from: tomorrow })).count).toBe(0);
      expect((await logs.findChanges({ ...page, to: tomorrow })).count).toBe(2);
    });

    it("keeps an email in lower case, and nothing that could be a password", async () => {
      await signIn({ email: " Owner@Example.com ", ip: "192.0.2.1", device: "x".repeat(900) });
      await signIn({ email: "my secret password" });
      const { rows } = await logs.findSignIns(page);
      expect(rows.map(({ email }) => email).sort()).toEqual(["owner@example.com", null].sort());
      expect(Math.max(...rows.map(({ device }) => device?.length ?? 0))).toBe(300);
    });

    it("deletes each log after its own period", async () => {
      const at = (days: number) => new Date(Date.now() - days * 86_400_000);
      const audit = { actor_type: "user" as const, action: "a", changes: [] as never };
      await service.createAuditLogs([
        { ...audit, outcome: "DONE", occurred_at: at(366) },
        { ...audit, outcome: "DONE", occurred_at: at(200) },
      ]);
      const auth = { actor_type: "user" as const, method: "PASSWORD" as const };
      await service.createAuthLogs([
        { ...auth, outcome: "FAILED", occurred_at: at(200) },
        { ...auth, outcome: "FAILED", occurred_at: at(10) },
      ]);
      await logs.purge({ audit: at(365), auth: at(183) });
      expect((await logs.findChanges(page)).count).toBe(1);
      expect((await logs.findSignIns(page)).count).toBe(1);
    });

    it("never stops the work it records", async () => {
      await change({ outcome: "SOMETHING" });
      expect(logger.error).toHaveBeenCalledWith(
        "The activity log missed: products.update by user_1",
        expect.anything(),
      );
    });
  },
});
