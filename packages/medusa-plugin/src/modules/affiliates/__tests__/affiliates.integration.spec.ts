import { moduleIntegrationTestRunner } from "@medusajs/test-utils";
import { AFFILIATES_MODULE } from "..";
import * as models from "../models";
import type AffiliatesModuleService from "../service";

jest.setTimeout(60_000);

moduleIntegrationTestRunner<AffiliatesModuleService>({
  moduleName: AFFILIATES_MODULE,
  resolve: `${__dirname}/..`,
  moduleModels: Object.values(models),
  testSuite: ({ service }) => {
    let affiliateId: string;
    const run = { minimumAmount: 50, providers: ["PAYPAL"] };
    const credit = (orderId: string, baseAmount = 1000, over = {}) =>
      service.creditOrder({
        orderId,
        affiliateId,
        source: "CODE",
        orderEmail: "shopper@example.com",
        baseAmount,
        currencyCode: "eur",
        ...over,
      });
    const approve = async (orderId: string) => {
      await service.scheduleApproval(orderId, new Date(Date.now() - 1000));
      await service.approveDueCommissions();
    };
    const entriesOf = (orderId: string) => service.listCommissionEntries({ order_id: orderId });

    beforeEach(async () => {
      const affiliate = await service.createAffiliates({
        handle: "sample-creator",
        display_name: "Sample Creator",
        contact_email: "creator@example.com",
        commission_rate: 0.1,
        payout_provider: "PAYPAL",
        payout_account: "creator@example.com",
        payout_ready_at: new Date(),
      });
      affiliateId = affiliate.id;
    });

    describe("attribution", () => {
      it("lets a code win over a link, whatever the order", async () => {
        const other = await service.createAffiliates({
          handle: "other",
          display_name: "Other",
          contact_email: "other@example.com",
          commission_rate: 0.1,
        });
        await service.attributeCart("cart_1", other.id, "LINK");
        await service.attributeCart("cart_1", affiliateId, "CODE");
        await service.attributeCart("cart_1", other.id, "LINK");
        const [attribution] = await service.listCartAttributions({ cart_id: "cart_1" });
        expect(attribution).toMatchObject({ affiliate_id: affiliateId, source: "CODE" });
      });

      it("credits an order once, even concurrently", async () => {
        const results = await Promise.all([credit("o1"), credit("o1"), credit("o1")]);
        expect(results.filter(Boolean)).toHaveLength(1);
        const [entry] = await entriesOf("o1");
        expect(Number(entry.amount)).toBe(100);
      });

      it("earns nothing on the affiliate's own order", async () => {
        expect(await credit("o1", 1000, { orderEmail: " Creator@Example.com" })).toBe(false);
        expect(await entriesOf("o1")).toHaveLength(0);
      });
    });

    describe("ledger", () => {
      it("approves only after the return window", async () => {
        await credit("o1");
        await service.approveDueCommissions();
        expect((await entriesOf("o1"))[0].status).toBe("PENDING");
        await service.scheduleApproval("o1", new Date(Date.now() + 60_000));
        await service.approveDueCommissions();
        expect((await entriesOf("o1"))[0].status).toBe("PENDING");
        await service.approveDueCommissions(new Date(Date.now() + 120_000));
        expect((await entriesOf("o1"))[0].status).toBe("APPROVED");
      });

      it("reduces an unpaid entry, then voids it, without counting a refund twice", async () => {
        await credit("o1");
        const partial = { orderId: "o1", refundId: "r1", refundedBase: 400, remainingBase: 600 };
        await service.reverseCommission(partial);
        await service.reverseCommission(partial);
        const [reduced] = await entriesOf("o1");
        expect(Number(reduced.amount)).toBe(60);
        await service.reverseCommission({ ...partial, refundId: "r2", remainingBase: 0 });
        expect((await entriesOf("o1"))[0].status).toBe("VOIDED");
      });

      it("deducts a refund made after payment from the next payout, once", async () => {
        await credit("o1");
        await approve("o1");
        const { payoutIds } = await service.preparePayoutRun(run);
        await service.approvePayouts(payoutIds, "user_1");
        await service.settlePayout(payoutIds[0], { paid: true });
        const refund = { orderId: "o1", refundId: "r1", refundedBase: 300, remainingBase: 700 };
        await service.reverseCommission(refund);
        await service.reverseCommission(refund);
        expect(await entriesOf("o1")).toHaveLength(2);

        await credit("o2");
        await approve("o2");
        const next = await service.preparePayoutRun(run);
        const payout = await service.retrieveAffiliatePayout(next.payoutIds[0]);
        expect(Number(payout.amount)).toBe(70);
      });
    });

    describe("refunds around a payout", () => {
      /** What onRefunded does: every refund of the order, each time, with what remains of all. */
      const refund = async (amounts: Record<string, number>) => {
        const total = Object.values(amounts).reduce((sum, amount) => sum + amount, 0);
        for (const [refundId, refundedBase] of Object.entries(amounts)) {
          await service.reverseCommission({
            orderId: "o1",
            refundId,
            refundedBase,
            remainingBase: 1000 - total,
          });
        }
      };
      const owed = async () =>
        (await entriesOf("o1")).reduce((sum, entry) => sum + Number(entry.amount), 0);
      const prepare = async () => {
        await approve("o1");
        const { payoutIds } = await service.preparePayoutRun(run);
        await service.approvePayouts(payoutIds, "user_1");
        return payoutIds[0];
      };

      it("does not deduct again what was taken off before the payout", async () => {
        await credit("o1");
        await refund({ r1: 200 });
        await service.settlePayout(await prepare(), { paid: true });
        await refund({ r1: 200 });
        expect(await owed()).toBe(80);
        await refund({ r1: 200, r2: 300 });
        await refund({ r1: 200, r2: 300 });
        expect(await owed()).toBe(50);
      });

      it("deducts a dispute that was lost after a refund", async () => {
        await credit("o1");
        await service.settlePayout(await prepare(), { paid: true });
        await refund({ r1: 200 });
        await refund({ lost: 300, r1: 200 });
        expect(await owed()).toBe(50);
      });

      it("counts once the refunds made while a payout failed", async () => {
        await credit("o1");
        const payoutId = await prepare();
        await refund({ r1: 200 });
        await service.settlePayout(payoutId, { paid: false, reason: "RETURNED" });
        await refund({ r1: 200, r2: 300 });
        expect(await owed()).toBe(50);
        await refund({ r1: 200, r2: 800 });
        expect(await owed()).toBe(0);
      });
    });

    describe("payouts", () => {
      it("rolls small totals over and never groups an entry twice", async () => {
        await credit("o1", 300);
        await approve("o1");
        expect((await service.preparePayoutRun(run)).payoutIds).toEqual([]);
        await credit("o2", 300);
        await approve("o2");
        const runs = await Promise.all([
          service.preparePayoutRun(run),
          service.preparePayoutRun(run),
        ]);
        const ids = runs.flatMap((result) => result.payoutIds);
        expect(ids).toHaveLength(1);
        expect(Number((await service.retrieveAffiliatePayout(ids[0])).amount)).toBe(60);
      });

      it("keeps the balance of an affiliate without a payout method", async () => {
        await service.updateAffiliates({ id: affiliateId, payout_ready_at: null });
        await credit("o1");
        await approve("o1");
        const result = await service.preparePayoutRun(run);
        expect(result).toEqual({ payoutIds: [], affiliatesWithoutMethod: [affiliateId] });
        expect((await entriesOf("o1"))[0].payout_id).toBeNull();
      });

      it("approves a payout once and frees its commissions when it fails", async () => {
        await credit("o1");
        await approve("o1");
        const { payoutIds } = await service.preparePayoutRun(run);
        expect(await service.approvePayouts(payoutIds, "user_1")).toEqual(payoutIds);
        expect(await service.approvePayouts(payoutIds, "user_2")).toEqual([]);
        await service.markPayoutSent(payoutIds[0], "batch_1");
        const failure = { paid: false as const, reason: "unclaimed" };
        expect(await service.settlePayout(payoutIds[0], failure)).toBe(true);
        expect(await service.settlePayout(payoutIds[0], failure)).toBe(false);
        expect((await entriesOf("o1"))[0]).toMatchObject({ status: "APPROVED", payout_id: null });
      });

      it("never pays a payout that was not approved", async () => {
        await credit("o1");
        await approve("o1");
        const { payoutIds } = await service.preparePayoutRun(run);
        expect(await service.settlePayout(payoutIds[0], { paid: true })).toBe(false);
      });

      it("records a manual payment once", async () => {
        await credit("o1");
        await approve("o1");
        const [entry] = await entriesOf("o1");
        const payout = await service.recordManualPayout([entry.id], "BANK-1", "user_1");
        expect(payout).toMatchObject({ provider: "MANUAL", status: "PAID" });
        await expect(service.recordManualPayout([entry.id], "BANK-2", "user_1")).rejects.toThrow(
          "approved, unpaid",
        );
      });
    });
  },
});
