import type { Context } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { missingSafetyFields, type SafetyInfo } from "./domain/safety-info";
import { lowestPriorPrice } from "./domain/prior-price";
import { ApprovedClaim, PriceDay, ProductSafetyInfo } from "./models";

/** Product safety information and evidence-backed claims. */
export default class ProductInfoModuleService extends MedusaService({
  ApprovedClaim,
  PriceDay,
  ProductSafetyInfo,
}) {
  /**
   * Record today's prices, keeping the lowest of the day.
   *
   * @param day The day.
   * @param prices The current prices.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async recordPrices(
    day: string,
    prices: { variantId: string; currencyCode: string; amount: number; onSale: boolean }[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    if (prices.length === 0) return;
    const known = await this.listPriceDays(
      { day, variant_id: [...new Set(prices.map((price) => price.variantId))] },
      {},
      sharedContext,
    );
    const byKey = new Map(known.map((row) => [`${row.variant_id}|${row.currency_code}`, row]));
    const created: Parameters<this["createPriceDays"]>[0] = [];
    for (const { variantId, currencyCode, amount, onSale } of prices) {
      const row = byKey.get(`${variantId}|${currencyCode}`);
      if (!row) {
        created.push({
          variant_id: variantId,
          currency_code: currencyCode,
          day,
          amount,
          on_sale: onSale,
        } as never);
      } else if (amount < Number(row.amount) || onSale !== row.on_sale) {
        await this.updatePriceDays(
          { id: row.id, amount: Math.min(amount, Number(row.amount)), on_sale: onSale },
          sharedContext,
        );
      }
    }
    if (created.length > 0) await this.createPriceDays(created as never, sharedContext);
  }

  /**
   * Give the reference price of each variant on sale.
   *
   * @param variantIds The variants.
   * @param currencyCode The currency.
   * @returns The lowest price of the 30 days before the sale, by variant.
   */
  async lowestPriorPrices(
    variantIds: string[],
    currencyCode: string,
  ): Promise<Record<string, number>> {
    const rows = await this.listPriceDays({
      variant_id: variantIds,
      currency_code: currencyCode,
    });
    const result: Record<string, number> = {};
    for (const variantId of variantIds) {
      const price = lowestPriorPrice(
        rows
          .filter((row) => row.variant_id === variantId)
          .map((row) => ({ day: row.day, amount: Number(row.amount), onSale: row.on_sale })),
      );
      if (price !== null) result[variantId] = price;
    }
    return result;
  }

  /**
   * Create or replace the safety information of a product.
   *
   * @param productId The product.
   * @param info The complete information.
   * @param operatorId Who verified it.
   * @param locales The store's locales.
   * @param sharedContext Medusa's transaction context.
   * @throws {MedusaError} If a field is missing; the message names each one.
   */
  @InjectTransactionManager()
  async saveSafetyInfo(
    productId: string,
    info: SafetyInfo,
    operatorId: string,
    locales: readonly string[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    this.assertComplete(info, locales);
    const values = {
      product_id: productId,
      manufacturer_name: info.manufacturer_name!,
      manufacturer_address: info.manufacturer_address!,
      manufacturer_country: info.manufacturer_country!.toLowerCase(),
      responsible_person_name: info.responsible_person_name ?? null,
      responsible_person_address: info.responsible_person_address ?? null,
      product_identifier: info.product_identifier!,
      warnings: info.warnings as Record<string, unknown>,
      verified_by: operatorId,
      verified_at: new Date(),
    };
    const [existing] = await this.listProductSafetyInfos(
      { product_id: productId },
      {},
      sharedContext,
    );
    if (existing) {
      await this.updateProductSafetyInfos({ id: existing.id, ...values }, sharedContext);
    } else {
      await this.createProductSafetyInfos(values, sharedContext);
    }
  }

  /**
   * Refuse to publish a product whose safety information is incomplete.
   *
   * @param productId The product.
   * @param locales The store's locales.
   * @throws {MedusaError} If a field is missing; the message names each one.
   */
  async assertPublishable(productId: string, locales: readonly string[]): Promise<void> {
    const [info] = await this.listProductSafetyInfos({ product_id: productId });
    this.assertComplete(info, locales);
  }

  /**
   * Approve a claim, which makes it visible on the storefront.
   *
   * @param claimId The claim.
   * @param operatorId Who approves it.
   * @throws {MedusaError} If the claim has no evidence reference.
   */
  async approveClaim(claimId: string, operatorId: string): Promise<void> {
    const claim = await this.retrieveApprovedClaim(claimId);
    if (!claim.evidence_ref?.trim()) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "A claim needs an evidence reference before it can be approved",
      );
    }
    await this.updateApprovedClaims({
      id: claimId,
      approved_by: operatorId,
      approved_at: new Date(),
    });
  }

  /**
   * Change a claim. The approval covers one text and its evidence, so it is removed.
   *
   * @param claimId The claim.
   * @param changes The new text or evidence.
   */
  async editClaim(
    claimId: string,
    changes: { claim_text?: string; evidence_ref?: string | null },
  ): Promise<void> {
    await this.updateApprovedClaims({
      id: claimId,
      ...changes,
      approved_by: null,
      approved_at: null,
    });
  }

  /**
   * List the claims customers may see.
   *
   * @param productId The product.
   * @param locale The customer's locale.
   * @returns The texts of the approved claims.
   */
  async listPublicClaims(productId: string, locale: string): Promise<string[]> {
    const claims = await this.listApprovedClaims({
      product_id: productId,
      locale,
      approved_at: { $ne: null },
    });
    return claims.map((claim) => claim.claim_text);
  }

  /**
   * Check safety information.
   *
   * @param info The information, if any.
   * @param locales The store's locales.
   * @throws {MedusaError} If a field is missing.
   */
  private assertComplete(info: SafetyInfo | undefined, locales: readonly string[]): void {
    const missing = missingSafetyFields(info, locales);
    if (missing.length > 0) {
      throw new MedusaError(
        MedusaError.Types.INVALID_DATA,
        `Product safety information is incomplete: ${missing.join(", ")}`,
      );
    }
  }
}
