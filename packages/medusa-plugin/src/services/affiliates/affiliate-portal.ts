import type { MedusaContainer } from "@medusajs/framework/types";
import { Modules } from "@medusajs/framework/utils";
import { cents } from "../../lib/money";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type { SignedLinks } from "../orders/order-links";
import type { PayoutProvider } from "../payouts/ports";

/** What an affiliate sees: only their own figures, and nothing about the buyers. */
export class AffiliatePortal {
  /** @param container Medusa's container. @param affiliates The ledger. @param links The store's address. @param providers The payout providers of the store. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly affiliates: AffiliatesModuleService,
    private readonly links: Pick<SignedLinks, "storeUrl">,
    private readonly providers: readonly PayoutProvider[],
  ) {}

  /**
   * Describe the account of an affiliate.
   *
   * @param affiliateId The signed-in affiliate.
   * @returns Their codes, link, commissions and payouts.
   */
  async describe(affiliateId: string) {
    const { affiliates } = this;
    const [affiliate, commissions, payouts] = await Promise.all([
      affiliates.retrieveAffiliate(affiliateId, { relations: ["promotions"] }),
      affiliates.listCommissionEntries(
        { affiliate_id: affiliateId },
        { order: { created_at: "DESC" } },
      ),
      affiliates.listAffiliatePayouts(
        { affiliate_id: affiliateId },
        { order: { created_at: "DESC" } },
      ),
    ]);
    const promotionIds = affiliate.promotions.map((entry) => entry.promotion_id);
    const promotions = promotionIds.length
      ? await this.container.resolve(Modules.PROMOTION).listPromotions({ id: promotionIds })
      : [];
    const totals = new Map<string, number>();
    for (const { status, currency_code, amount } of commissions) {
      const key = `${currency_code}|${status}`;
      totals.set(key, cents((totals.get(key) ?? 0) + Number(amount)));
    }
    return {
      name: affiliate.display_name,
      status: affiliate.status,
      commission_rate: affiliate.commission_rate,
      link: `${this.links.storeUrl}/r/${affiliate.handle}`,
      codes: promotions.map((promotion) => promotion.code),
      payout_method: {
        available: this.providers,
        provider: affiliate.payout_provider,
        ready: Boolean(affiliate.payout_ready_at),
        account:
          affiliate.payout_provider === "PAYPAL" ? maskEmail(affiliate.payout_account) : null,
      },
      totals: [...totals].map(([key, amount]) => {
        const [currency_code, status] = key.split("|");
        return { currency_code, status, amount };
      }),
      commissions: commissions.slice(0, 100).map((entry) => ({
        date: entry.created_at,
        amount: Number(entry.amount),
        currency_code: entry.currency_code,
        status: entry.status,
      })),
      payouts: payouts.map((payout) => ({
        date: payout.created_at,
        amount: Number(payout.amount),
        currency_code: payout.currency_code,
        status: payout.status,
        paid_at: payout.paid_at,
      })),
    };
  }
}

/** @param email An email. @returns Enough of it to recognise it. */
function maskEmail(email: string | null): string | null {
  return email && email.replace(/^(.).*(@.*)$/, "$1…$2");
}
