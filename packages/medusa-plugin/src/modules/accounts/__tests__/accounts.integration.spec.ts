import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { ACCOUNTS_MODULE } from "..";
import { SignInGuard } from "../../../services/accounts/sign-in-guard";
import * as models from "../models";
import type AccountsModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<AccountsModuleService>({
  moduleName: ACCOUNTS_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    const owner = (id: string) => ({ id, email: `${id}@example.com` });

    it("makes owners of the users who have no role, once", async () => {
      await service.createOperatorAccounts({
        user_id: "user_2",
        email: "user_2@example.com",
        role: "SUPPORT",
      });
      expect(await service.makeOwners([owner("user_1"), owner("user_2")])).toBe(1);
      expect(await service.makeOwners([owner("user_1"), owner("user_2")])).toBe(0);
      const [kept] = await service.listOperatorAccounts({ user_id: "user_2" });
      expect(kept!.role).toBe("SUPPORT");
    });

    it("always keeps an owner who can sign in", async () => {
      await service.makeOwners([owner("user_1"), owner("user_2")]);
      // An invitation is not an owner yet.
      await service.createOperatorAccounts({ email: "invited@example.com", role: "OWNER" });
      const accounts = await service.listOperatorAccounts({ user_id: ["user_1", "user_2"] });
      const results = await Promise.allSettled([
        service.remove(accounts[0]!.id),
        service.change(accounts[1]!.id, { role: "MANAGER" }, "user_1"),
      ]);
      expect(results.map(({ status }) => status).sort()).toEqual(["fulfilled", "rejected"]);
    });

    it("gives the role of an invitation once, to the email that was invited", async () => {
      await service.createOperatorAccounts({ email: "new@example.com", role: "MANAGER" });
      expect(await service.claim("user_9", "other@example.com")).toBeNull();
      expect(await service.claim("user_1", "New@example.com")).toBe("MANAGER");
      expect(await service.claim("user_2", "new@example.com")).toBeNull();
    });

    describe("the sign-in guard", () => {
      const guard = () => new SignInGuard(service, "secret");
      const attempt = { area: "sign-in" as const, ip: "192.0.2.1", email: "owner@example.com" };
      const start = new Date("2026-01-01T10:00:00Z");
      const at = (seconds: number) => new Date(start.getTime() + seconds * 1000);

      it("makes an address wait longer after each failure, then forgets", async () => {
        const waits: number[] = [];
        let time = 0;
        for (let index = 0; index < 9; index++) {
          let verdict = await guard().enter(attempt, at(time));
          waits.push(verdict.refusedForSeconds);
          time += verdict.refusedForSeconds;
          if (verdict.refusedForSeconds) verdict = await guard().enter(attempt, at(time));
          expect(verdict.refusedForSeconds).toBe(0);
        }
        expect(waits).toEqual([0, 0, 0, 0, 0, 5, 10, 20, 40]);
        const later = await guard().enter(attempt, at(time + 2 * 3600));
        expect(later).toEqual({ refusedForSeconds: 0, holdSeconds: 0 });
      });

      it("counts attempts that are sent together", async () => {
        const verdicts = await Promise.all(
          Array.from({ length: 20 }, () => guard().enter(attempt, start)),
        );
        expect(verdicts.filter(({ refusedForSeconds }) => refusedForSeconds === 0)).toHaveLength(5);
      });

      it("never locks an email that is attacked from many addresses", async () => {
        for (let index = 0; index < 60; index++) {
          await guard().enter({ ...attempt, ip: `198.51.100.${index}` }, start);
        }
        const verdict = await guard().enter({ ...attempt, ip: "203.0.113.7" }, at(1));
        expect(verdict).toEqual({ refusedForSeconds: 0, holdSeconds: 10 });
      });

      it("does not count what worked", async () => {
        for (let index = 0; index < 20; index++) {
          expect((await guard().enter(attempt, at(index))).refusedForSeconds).toBe(0);
          await guard().release(attempt);
        }
      });

      it("limits the links sent to one email, whatever the address", async () => {
        const sent = [0, 1, 2, 3, 70].map((seconds) => at(seconds));
        const answers: boolean[] = [];
        for (const time of sent) answers.push(await guard().mayEmail("a@example.com", time));
        expect(answers).toEqual([true, true, true, false, true]);
      });

      it("keeps no email and no address in the database", async () => {
        await guard().enter(attempt, start);
        const rows = JSON.stringify(await service.listSignInThrottles({}));
        expect(rows).not.toMatch(/owner@|192\.0\.2/);
      });
    });
  },
});
