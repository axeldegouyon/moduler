import { updateCartPromotionsWorkflow } from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  PromotionActions,
} from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import type AffiliatesModuleService from "../../modules/affiliates/service";

/** Why a code was refused; the storefront words it. */
export type CodeRefusal =
  | "UNKNOWN"
  | "NOT_STARTED"
  | "EXPIRED"
  | "USED_UP"
  | "OTHER_EMAIL"
  | "ONE_CODE_PER_ORDER"
  | "NOT_APPLICABLE";

interface CartCodesRow {
  email: string | null;
  promotions?: ({ id: string; code: string; is_automatic: boolean } | null)[];
}

/** Applies codes to carts, one per order, and says why a code is refused. */
export class CartCodes {
  /**
   * @param container Medusa's container.
   * @param coupons The issued single-use codes.
   * @param promotions The store's rule for a second code.
   */
  constructor(
    private readonly container: MedusaContainer,
    private readonly coupons: AffiliatesModuleService,
    private readonly promotions: StoreConfig["promotions"],
  ) {}

  /**
   * Apply a code to a cart.
   *
   * @param cartId The cart.
   * @param input The code as typed.
   * @returns Null when it applies, otherwise why it does not.
   * @throws {MedusaError} If the cart does not exist.
   */
  async apply(cartId: string, input: string): Promise<CodeRefusal | null> {
    const cart = await this.readCart(cartId);
    if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Cart not found");
    const service = this.container.resolve(Modules.PROMOTION);
    const code = input.trim();
    const [promotion] = await service.listPromotions(
      { code: [...new Set([code, code.toUpperCase()])] },
      { relations: ["campaign", "campaign.budget"] },
    );
    if (!promotion || promotion.status !== "active" || promotion.is_automatic) return "UNKNOWN";

    const now = Date.now();
    const { starts_at, ends_at, budget } = promotion.campaign ?? {};
    if (starts_at && new Date(starts_at).getTime() > now) return "NOT_STARTED";
    if (ends_at && new Date(ends_at).getTime() < now) return "EXPIRED";
    const spent = isSpent(budget?.limit, budget?.used);
    const { limit, used } = promotion as { limit?: number | null; used?: number };
    if (spent || isSpent(limit, used)) return "USED_UP";
    // Before checkout a cart has no email yet; the code is checked again with the order.
    if (cart.email && !(await this.isAllowedFor([promotion.id], cart.email))) return "OTHER_EMAIL";

    const current = manualCodes(cart);
    if (current.includes(promotion.code!)) return null;
    if (current.length > 0 && this.promotions.secondCode === "refuse") return "ONE_CODE_PER_ORDER";
    await this.replace(cartId, [promotion.code!]);
    const after = await this.readCart(cartId);
    if (after && manualCodes(after).includes(promotion.code!)) return null;
    // The cart does not meet the code's conditions, so the previous code is kept.
    if (current.length > 0) await this.replace(cartId, current);
    return "NOT_APPLICABLE";
  }

  /**
   * Remove the codes of a cart.
   *
   * @param cartId The cart.
   */
  async clear(cartId: string): Promise<void> {
    await this.replace(cartId, []);
  }

  /**
   * Tell whether an email may use promotions bound to a person.
   *
   * @param promotionIds The promotions.
   * @param email The email of the cart, if it is known.
   * @returns False when one of them belongs to someone else, or to nobody known yet.
   */
  async isAllowedFor(promotionIds: string[], email: string | null): Promise<boolean> {
    if (promotionIds.length === 0) return true;
    const issued = await this.coupons.listIssuedCoupons({ promotion_id: promotionIds });
    return issued.every((coupon) => coupon.recipient_email === email?.trim().toLowerCase());
  }

  /** @param cartId The cart. @param codes The only codes it keeps. */
  private async replace(cartId: string, codes: string[]): Promise<void> {
    await updateCartPromotionsWorkflow(this.container).run({
      input: { cart_id: cartId, promo_codes: codes, action: PromotionActions.REPLACE },
    });
  }

  /** @param cartId The cart. @returns Its email and promotions, or undefined. */
  private async readCart(cartId: string): Promise<CartCodesRow | undefined> {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: ["email", "promotions.id", "promotions.code", "promotions.is_automatic"],
      filters: { id: cartId },
    });
    return (data as unknown as CartCodesRow[])[0];
  }
}

/** @param limit The most uses, if any. @param used The uses so far. @returns True at the limit. */
function isSpent(limit: unknown, used: unknown): boolean {
  return limit !== null && limit !== undefined && Number(used ?? 0) >= Number(limit);
}

/** @param cart A cart. @returns The codes the shopper typed. */
function manualCodes(cart: CartCodesRow): string[] {
  return (cart.promotions ?? []).flatMap((promotion) =>
    promotion && !promotion.is_automatic ? [promotion.code] : [],
  );
}
