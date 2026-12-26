import { randomUUID } from "node:crypto";
import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { cents } from "../../lib/money";
import { lockKey, sql } from "../../lib/sql";
import {
  Affiliate,
  AffiliatePayout,
  AffiliatePromotion,
  CartAttribution,
  CommissionEntry,
  IssuedCoupon,
  OrderAttribution,
} from "./models";

export type AttributionSource = "CODE" | "LINK";
export type PayoutRecord = InferTypeOf<typeof AffiliatePayout>;

export interface CreditOrderInput {
  orderId: string;
  affiliateId: string;
  source: AttributionSource;
  /** Email on the order, to detect a self-referral. */
  orderEmail: string;
  /** Value of the items after discounts, without VAT or shipping. */
  baseAmount: number;
  currencyCode: string;
}

/** Affiliates, attribution, commission ledger, payouts and single-use coupons. */
export default class AffiliatesModuleService extends MedusaService({
  Affiliate,
  AffiliatePayout,
  AffiliatePromotion,
  CartAttribution,
  CommissionEntry,
  IssuedCoupon,
  OrderAttribution,
}) {
  /**
   * Remember who referred a cart. A code wins over a link; otherwise the last one wins.
   *
   * @param cartId The cart.
   * @param affiliateId The affiliate.
   * @param source How the shopper came.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async attributeCart(
    cartId: string,
    affiliateId: string,
    source: AttributionSource,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await sql(
      sharedContext,
      `insert into cart_attribution (cart_id, affiliate_id, source, captured_at)
       values (?, ?, ?, now())
       on conflict (cart_id) do update
         set affiliate_id = excluded.affiliate_id, source = excluded.source,
             captured_at = excluded.captured_at, updated_at = now(), deleted_at = null
         where not (cart_attribution.source = 'CODE' and excluded.source = 'LINK'
                    and cart_attribution.deleted_at is null)`,
      [cartId, affiliateId, source],
    );
  }

  /**
   * Credit an order to an affiliate and open its commission, once per order.
   *
   * @param input The order and its affiliate.
   * @param sharedContext Medusa's transaction context.
   * @returns True when the order was credited, false for a repeat, an inactive affiliate
   *   or an affiliate's own order.
   */
  @InjectTransactionManager()
  async creditOrder(
    input: CreditOrderInput,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    await lockKey(sharedContext, `commission:${input.orderId}`);
    const [credited] = await this.listOrderAttributions(
      { order_id: input.orderId },
      {},
      sharedContext,
    );
    if (credited) return false;
    const affiliate = await this.retrieveAffiliate(input.affiliateId, {}, sharedContext);
    const sameEmail =
      affiliate.contact_email.trim().toLowerCase() === input.orderEmail.trim().toLowerCase();
    if (affiliate.status !== "ACTIVE" || sameEmail) return false;

    await this.createOrderAttributions(
      {
        order_id: input.orderId,
        affiliate_id: affiliate.id,
        source: input.source,
        attributed_at: new Date(),
      },
      sharedContext,
    );
    await this.createCommissionEntries(
      {
        order_id: input.orderId,
        affiliate_id: affiliate.id,
        base_amount: input.baseAmount,
        rate: affiliate.commission_rate,
        amount: cents(input.baseAmount * affiliate.commission_rate),
        currency_code: input.currencyCode,
      },
      sharedContext,
    );
    return true;
  }

  /**
   * Start the wait before a commission is approved, once the order is delivered.
   *
   * @param orderId The delivered order.
   * @param approveAfter The end of its return window.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async scheduleApproval(
    orderId: string,
    approveAfter: Date,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await sql(
      sharedContext,
      `update commission_entry set approve_after = ?, updated_at = now()
       where order_id = ? and refund_id is null and status = 'PENDING' and approve_after is null`,
      [approveAfter, orderId],
    );
  }

  /**
   * Approve the commissions whose return window has passed.
   *
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns How many were approved.
   */
  @InjectTransactionManager()
  async approveDueCommissions(
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<number> {
    const approved = await sql<unknown[]>(
      sharedContext,
      `update commission_entry set status = 'APPROVED', updated_at = now()
       where status = 'PENDING' and approve_after <= ? and not is_held and deleted_at is null
       returning id`,
      [now],
    );
    return approved.length;
  }

  /**
   * Hold the commission of an order while its payment is disputed, or release it. One that is
   * already in a payout stays there; if the dispute is lost, the next payout is reduced.
   *
   * @param orderId The order.
   * @param isHeld Whether to hold it.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async holdCommission(
    orderId: string,
    isHeld: boolean,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    // The lock of the payouts, so that none is prepared with a commission that is being held.
    await lockKey(sharedContext, "affiliate-payouts");
    await sql(
      sharedContext,
      `update commission_entry set is_held = ?, updated_at = now()
       where order_id = ? and refund_id is null and payout_id is null and is_held <> ?`,
      [isHeld, orderId, isHeld],
    );
  }

  /**
   * Take a refund off the commission of its order. The entry is reduced or voided while
   * it is unpaid; once it is in a payout, a negative entry is deducted from the next one.
   * Together the entries never go below what remains, so a refund that was already taken off
   * before the payout is not deducted again when another one follows.
   *
   * @param refund The refund, its share of the commission base, and the base that remains
   *   after every refund of the order.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async reverseCommission(
    refund: { orderId: string; refundId: string; refundedBase: number; remainingBase: number },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    await lockKey(sharedContext, `commission:${refund.orderId}`);
    const entries = await this.listCommissionEntries(
      { order_id: refund.orderId },
      {},
      sharedContext,
    );
    const original = entries.find((entry) => entry.refund_id === null);
    if (!original || original.status === "VOIDED") return;

    const reversed = entries
      .filter((entry) => entry.refund_id !== null)
      .reduce((sum, entry) => sum - Number(entry.base_amount), 0);
    const current = Number(original.base_amount);
    const remaining = Math.max(refund.remainingBase, 0);
    if (original.status !== "PAID" && !original.payout_id) {
      // A payout that failed leaves the negative entries made while it was on its way.
      const base = cents(Math.min(current, remaining + reversed));
      await this.updateCommissionEntries(
        {
          id: original.id,
          base_amount: base,
          amount: cents(base * original.rate),
          ...(base === 0 && { status: "VOIDED" as const }),
        },
        sharedContext,
      );
      return;
    }
    if (entries.some((entry) => entry.refund_id === refund.refundId)) return;
    const base = cents(Math.min(refund.refundedBase, current - reversed - remaining));
    if (base <= 0) return;
    await this.createCommissionEntries(
      {
        order_id: refund.orderId,
        affiliate_id: original.affiliate_id,
        refund_id: refund.refundId,
        base_amount: -base,
        rate: original.rate,
        amount: -cents(base * original.rate),
        currency_code: original.currency_code,
        status: "APPROVED",
      },
      sharedContext,
    );
  }

  /**
   * Group approved commissions into one pending payout per affiliate and currency. Totals
   * below the minimum wait for the next run.
   *
   * @param settings The store's minimum and enabled providers.
   * @param sharedContext Medusa's transaction context.
   * @returns The new payouts, and the affiliates to ask for a payout method.
   */
  @InjectTransactionManager()
  async preparePayoutRun(
    settings: { minimumAmount: number; providers: readonly string[] },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ payoutIds: string[]; affiliatesWithoutMethod: string[] }> {
    await lockKey(sharedContext, "affiliate-payouts");
    const entries = await this.listCommissionEntries(
      { status: "APPROVED", payout_id: null, is_held: false },
      { relations: ["affiliate"] },
      sharedContext,
    );
    const groups = new Map<string, typeof entries>();
    for (const entry of entries) {
      const key = `${entry.affiliate_id}|${entry.currency_code}`;
      groups.set(key, [...(groups.get(key) ?? []), entry]);
    }

    const payoutIds: string[] = [];
    const withoutMethod = new Set<string>();
    for (const group of groups.values()) {
      const total = cents(group.reduce((sum, entry) => sum + Number(entry.amount), 0));
      if (total <= 0 || total < settings.minimumAmount) continue;
      const { affiliate, currency_code } = group[0];
      const provider = affiliate.payout_provider;
      if (!provider || !affiliate.payout_ready_at || !settings.providers.includes(provider)) {
        withoutMethod.add(affiliate.id);
        continue;
      }
      const payout = await this.createAffiliatePayouts(
        {
          affiliate_id: affiliate.id,
          provider,
          amount: total,
          currency_code,
          idempotency_key: randomUUID(),
        },
        sharedContext,
      );
      await this.updateCommissionEntries(
        group.map((entry) => ({ id: entry.id, payout_id: payout.id })),
        sharedContext,
      );
      payoutIds.push(payout.id);
    }
    return { payoutIds, affiliatesWithoutMethod: [...withoutMethod] };
  }

  /**
   * Approve pending payouts, which allows them to be sent.
   *
   * @param payoutIds The payouts.
   * @param operatorId Who approves them; "automatic" for a store that chose it.
   * @param sharedContext Medusa's transaction context.
   * @returns The ids that were pending and are now approved.
   */
  @InjectTransactionManager()
  async approvePayouts(
    payoutIds: string[],
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<string[]> {
    if (payoutIds.length === 0) return [];
    const rows = await sql<{ id: string }[]>(
      sharedContext,
      `update affiliate_payout
       set status = 'APPROVED', approved_by = ?, approved_at = now(), updated_at = now()
       where status = 'PENDING' and id in (${payoutIds.map(() => "?").join(",")}) returning id`,
      [operatorId, ...payoutIds],
    );
    return rows.map((row) => row.id);
  }

  /**
   * Record that the provider accepted a payout.
   *
   * @param payoutId The approved payout.
   * @param providerRef The provider's reference.
   */
  async markPayoutSent(payoutId: string, providerRef: string): Promise<void> {
    await this.updateAffiliatePayouts({
      selector: { id: payoutId, status: "APPROVED" },
      data: { status: "SENT", provider_ref: providerRef },
    });
  }

  /**
   * Record the final result of a payout. Its commissions become PAID, or are freed for
   * the next run when it failed. A repeated result changes nothing.
   *
   * @param payoutId The payout.
   * @param result Whether the money arrived, and why not.
   * @param sharedContext Medusa's transaction context.
   * @returns True when the payout changed.
   */
  @InjectTransactionManager()
  async settlePayout(
    payoutId: string,
    result: { paid: true } | { paid: false; reason: string },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<boolean> {
    // A paid payout can still be returned by the provider; a failed one is final.
    const from = result.paid ? ["APPROVED", "SENT"] : ["APPROVED", "SENT", "PAID"];
    const [payout] = await sql<{ id: string }[]>(
      sharedContext,
      `update affiliate_payout
       set status = ?, failure_reason = ?, paid_at = ?, updated_at = now()
       where id = ? and status in (${from.map(() => "?").join(",")}) returning id`,
      [
        result.paid ? "PAID" : "FAILED",
        result.paid ? null : result.reason,
        result.paid ? new Date() : null,
        payoutId,
        ...from,
      ],
    );
    if (!payout) return false;
    await sql(
      sharedContext,
      result.paid
        ? "update commission_entry set status = 'PAID', updated_at = now() where payout_id = ?"
        : `update commission_entry set status = 'APPROVED', payout_id = null, updated_at = now()
           where payout_id = ?`,
      [payoutId],
    );
    return true;
  }

  /**
   * Record a payment made outside the system.
   *
   * @param entryIds Approved commissions of one affiliate, in one currency.
   * @param reference The bank reference.
   * @param operatorId Who paid.
   * @param sharedContext Medusa's transaction context.
   * @returns The payout.
   * @throws {MedusaError} If the entries are not payable together.
   */
  @InjectTransactionManager()
  async recordManualPayout(
    entryIds: string[],
    reference: string,
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<PayoutRecord> {
    await lockKey(sharedContext, "affiliate-payouts");
    const entries = await this.listCommissionEntries({ id: entryIds }, {}, sharedContext);
    const [first] = entries;
    const payable =
      first &&
      entries.length === new Set(entryIds).size &&
      entries.every(
        (entry) =>
          entry.status === "APPROVED" &&
          !entry.payout_id &&
          !entry.is_held &&
          entry.affiliate_id === first.affiliate_id &&
          entry.currency_code === first.currency_code,
      );
    const total = cents(entries.reduce((sum, entry) => sum + Number(entry.amount), 0));
    if (!payable || total <= 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "Choose approved, unpaid commissions of one affiliate, in one currency, with a positive total",
      );
    }
    const now = new Date();
    const payout = await this.createAffiliatePayouts(
      {
        affiliate_id: first.affiliate_id,
        provider: "MANUAL",
        amount: total,
        currency_code: first.currency_code,
        status: "PAID",
        idempotency_key: randomUUID(),
        provider_ref: reference,
        approved_by: operatorId,
        approved_at: now,
        paid_at: now,
      },
      sharedContext,
    );
    await this.updateCommissionEntries(
      entries.map((entry) => ({ id: entry.id, payout_id: payout.id, status: "PAID" as const })),
      sharedContext,
    );
    return payout as PayoutRecord;
  }
}
