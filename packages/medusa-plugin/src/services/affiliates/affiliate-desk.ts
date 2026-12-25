import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { cents } from "../../lib/money";
import type AffiliatesModuleService from "../../modules/affiliates/service";

export interface AffiliateInput {
  handle: string;
  display_name: string;
  contact_email: string;
  commission_rate?: number;
  status?: "ACTIVE" | "PAUSED" | "CLOSED";
  codes?: string[];
}

/** What operators do with affiliates and their commissions. */
export class AffiliateDesk {
  /** @param container Medusa's container. @param affiliates The affiliates. @param settings The store's defaults. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly affiliates: AffiliatesModuleService,
    private readonly settings: StoreConfig["affiliates"],
  ) {}

  /** @returns The affiliates, with their codes and the approved amounts not paid yet. */
  async list() {
    const [affiliates, owed] = await Promise.all([
      this.affiliates.listAffiliates(
        {},
        { relations: ["promotions"], order: { display_name: "ASC" } },
      ),
      this.affiliates.listCommissionEntries({ status: "APPROVED" }),
    ]);
    const ids = affiliates.flatMap(({ promotions }) => promotions.map((row) => row.promotion_id));
    const promotions = ids.length
      ? await this.promotions().listPromotions({ id: ids }, { take: ids.length })
      : [];
    const codes = new Map(promotions.map((promotion) => [promotion.id, promotion.code!]));
    return affiliates.map(({ promotions: linked, ...affiliate }) => {
      const amounts = new Map<string, number>();
      for (const entry of owed) {
        if (entry.affiliate_id !== affiliate.id) continue;
        const sum = (amounts.get(entry.currency_code) ?? 0) + Number(entry.amount);
        amounts.set(entry.currency_code, cents(sum));
      }
      return {
        ...affiliate,
        codes: linked.flatMap((row) => codes.get(row.promotion_id) ?? []),
        owed: [...amounts].map(([currency_code, amount]) => ({ currency_code, amount })),
      };
    });
  }

  /**
   * Register an affiliate.
   *
   * @param input The affiliate and their codes.
   * @returns The affiliate's id.
   * @throws {MedusaError} If the handle, the email or a code is already used, or a code is unknown.
   */
  async create(input: AffiliateInput): Promise<string> {
    const { codes = [], commission_rate, ...values } = input;
    await this.assertFree(values);
    const promotionIds = await this.findPromotions(codes, null);
    const affiliate = await this.affiliates.createAffiliates({
      ...values,
      commission_rate: commission_rate ?? this.settings.defaultCommissionRate,
    });
    await this.link(affiliate.id, promotionIds);
    return affiliate.id;
  }

  /**
   * Change an affiliate. A new rate applies to future orders only.
   *
   * @param id The affiliate.
   * @param changes What changes; `codes` replaces the whole list.
   * @throws {MedusaError} If the handle, the email or a code is already used, or a code is unknown.
   */
  async update(id: string, changes: Partial<AffiliateInput>): Promise<void> {
    const { codes, ...values } = changes;
    await this.assertFree(values, id);
    const promotionIds = codes && (await this.findPromotions(codes, id));
    await this.affiliates.updateAffiliates({ id, ...values });
    if (!promotionIds) return;
    const linked = await this.affiliates.listAffiliatePromotions({ affiliate_id: id });
    const removed = linked.filter((row) => !promotionIds.includes(row.promotion_id));
    await this.affiliates.deleteAffiliatePromotions(removed.map((row) => row.promotion_id));
    await this.link(
      id,
      promotionIds.filter((promotion) => !linked.some((row) => row.promotion_id === promotion)),
    );
  }

  /**
   * List commissions for the monthly report.
   *
   * @param filter A status and a month, `YYYY-MM`.
   * @returns One flat row per commission.
   */
  async commissions(filter: {
    status?: "PENDING" | "APPROVED" | "VOIDED" | "PAID";
    month?: string;
  }) {
    const start = filter.month && new Date(`${filter.month}-01T00:00:00Z`);
    const end = start && new Date(Date.UTC(start.getUTCFullYear(), start.getUTCMonth() + 1, 1));
    const entries = await this.affiliates.listCommissionEntries(
      {
        ...(filter.status && { status: filter.status }),
        ...(start && { created_at: { $gte: start, $lt: end } }),
      } as never,
      { relations: ["affiliate", "payout"], order: { created_at: "ASC" } },
    );
    return entries.map((entry) => ({
      id: entry.id,
      affiliate_id: entry.affiliate_id,
      affiliate: entry.affiliate.display_name,
      order_id: entry.order_id,
      kind: entry.refund_id ? "refund" : "order",
      base_amount: Number(entry.base_amount),
      rate: entry.rate,
      amount: Number(entry.amount),
      currency_code: entry.currency_code,
      status: entry.status,
      created_at: new Date(entry.created_at).toISOString(),
      paid_at: entry.payout?.paid_at ? new Date(entry.payout.paid_at).toISOString() : null,
      reference: entry.payout?.provider_ref ?? null,
    }));
  }

  /** @param values The new handle or email. @param id The affiliate that may keep them. */
  private async assertFree(values: Partial<AffiliateInput>, id?: string): Promise<void> {
    for (const key of ["handle", "contact_email"] as const) {
      if (!values[key]) continue;
      const [other] = await this.affiliates.listAffiliates({ [key]: values[key] });
      if (other && other.id !== id) {
        throw new MedusaError(MedusaError.Types.DUPLICATE_ERROR, `This ${key} is already used`);
      }
    }
  }

  /** @param codes Codes of promotions. @param id The affiliate that may already have them. @returns Their ids. */
  private async findPromotions(codes: string[], id: string | null): Promise<string[]> {
    if (codes.length === 0) return [];
    const promotions = await this.promotions().listPromotions({ code: codes });
    const unknown = codes.filter((code) => !promotions.some((row) => row.code === code));
    if (unknown.length > 0) {
      throw new MedusaError(
        MedusaError.Types.NOT_FOUND,
        `Create these promotions first: ${unknown.join(", ")}`,
      );
    }
    const ids = promotions.map((promotion) => promotion.id);
    const taken = await this.affiliates.listAffiliatePromotions({ promotion_id: ids });
    if (taken.some((row) => row.affiliate_id !== id)) {
      throw new MedusaError(
        MedusaError.Types.DUPLICATE_ERROR,
        "A code already belongs to another affiliate",
      );
    }
    return ids;
  }

  /** @param affiliateId An affiliate. @param promotionIds Promotions that become theirs. */
  private async link(affiliateId: string, promotionIds: string[]): Promise<void> {
    if (promotionIds.length === 0) return;
    await this.affiliates.createAffiliatePromotions(
      promotionIds.map((promotion_id) => ({ promotion_id, affiliate_id: affiliateId })),
    );
  }

  /** @returns Medusa's promotions. */
  private promotions() {
    return this.container.resolve(Modules.PROMOTION);
  }
}
