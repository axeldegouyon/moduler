import { type OutboundEvent, type StoreConfig, storeUrl } from "@modulerjs/config";
import type ReviewsModuleService from "../../modules/reviews/service";
import type { SignedLinks } from "../orders/order-links";

/** Builds the links of the marketing emails, when an event is sent; they are never stored. */
export class JourneyLinks {
  /** @param links Signs links. @param reviews Issues review links. @param config The store. */
  constructor(
    private readonly links: Pick<SignedLinks, "link">,
    private readonly reviews: Pick<ReviewsModuleService, "issueInvite">,
    private readonly config: Pick<StoreConfig, "identity" | "defaultLocale" | "links">,
  ) {}

  /**
   * Build the links an event needs.
   *
   * @param event The event.
   * @param contactLocale The contact's language, if known.
   * @returns The extra properties.
   */
  async forEvent(
    event: OutboundEvent,
    contactLocale: string | null,
  ): Promise<Record<string, string>> {
    const locale = contactLocale ?? this.config.defaultLocale;
    const { cartDays, reviewDays } = this.config.links;
    const { cart_id, order_id } = event.properties as { cart_id?: string; order_id?: string };
    if (event.name === "cart.abandoned" && cart_id) {
      return { resume_url: this.links.link(locale, "cart", "cart-resume", cart_id, cartDays) };
    }
    if (event.name === "review.requested" && order_id) {
      const token = await this.reviews.issueInvite(order_id, reviewDays);
      return token
        ? { review_url: `${storeUrl(this.config)}/${locale}/review#token=${token}` }
        : {};
    }
    return {};
  }
}
