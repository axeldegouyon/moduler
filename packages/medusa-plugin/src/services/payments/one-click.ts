import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError } from "@medusajs/framework/utils";
import { type AccountCarts, CART_KIND, type CartSummary } from "./account-carts";
import type { CardPaymentResult, CardPayments } from "./card-payments";
import type { SavedCard, SavedCards } from "./saved-cards";

/** Buys again with the address and a card of the account. The customer always clicks to pay. */
export class OneClickBuy {
  /** @param container Medusa's container. @param carts Builds carts. @param cards The cards. @param payments Pays. */
  constructor(
    private readonly container: MedusaContainer,
    private readonly carts: AccountCarts,
    private readonly cards: SavedCards,
    private readonly payments: CardPayments,
  ) {}

  /**
   * Prepare the summary shown before the order button. Nothing is charged.
   *
   * @param customerId The signed-in customer.
   * @param items What they want.
   * @returns The totals and the cards they can pay with.
   * @throws {MedusaError} If the customer has no card or no default address.
   */
  async prepare(
    customerId: string,
    items: { variantId: string; quantity: number }[],
  ): Promise<{ cart: CartSummary; cards: SavedCard[] }> {
    const cards = await this.cards.list(customerId);
    if (cards.length === 0) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "No saved card");
    }
    const cart = await this.carts.build({ customerId, items, kind: "one-click" });
    return { cart, cards };
  }

  /**
   * Pay a prepared order.
   *
   * @param customerId The signed-in customer.
   * @param cartId The cart that `prepare` returned.
   * @param cardId One of their cards.
   * @returns The order, or what the bank wants confirmed.
   * @throws {MedusaError} If the cart or the card is not theirs, or the card is refused.
   */
  async pay(customerId: string, cartId: string, cardId: string): Promise<CardPaymentResult> {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: ["customer_id", "metadata"],
      filters: { id: cartId },
    });
    const [cart] = data;
    if (cart?.customer_id !== customerId || cart.metadata?.[CART_KIND] !== "one-click") {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown cart");
    }
    await this.cards.retrieve(customerId, cardId);
    return this.payments.pay(cartId, { customerId, paymentMethodId: cardId });
  }
}
