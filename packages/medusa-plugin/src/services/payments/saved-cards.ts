import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { paymentProviderId } from "@modulerjs/config";

/** Medusa's id of the only provider that keeps cards. */
export const CARD_PROVIDER = paymentProviderId("stripe");

export interface SavedCard {
  id: string;
  brand: string;
  last4: string;
  exp_month: number;
  exp_year: number;
}

/** Lists and removes the cards a customer saved. Stripe keeps them; nothing is copied here. */
export class SavedCards {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * List the cards of a customer.
   *
   * @param customerId The signed-in customer.
   * @returns The cards, without anything that could pay.
   */
  async list(customerId: string): Promise<SavedCard[]> {
    const holder = await this.accountHolder(customerId);
    if (!holder) return [];
    const methods = await this.container.resolve(Modules.PAYMENT).listPaymentMethods({
      provider_id: CARD_PROVIDER,
      context: { account_holder: holder } as never,
    });
    return methods.flatMap(({ id, data }) => {
      const card = data.card as Omit<SavedCard, "id"> | undefined;
      if (!card) return [];
      const { brand, last4, exp_month, exp_year } = card;
      return [{ id, brand, last4, exp_month, exp_year }];
    });
  }

  /**
   * Find a card of a customer.
   *
   * @param customerId The signed-in customer.
   * @param cardId The card.
   * @returns The card.
   * @throws {MedusaError} If the customer has no such card.
   */
  async retrieve(customerId: string, cardId: string): Promise<SavedCard> {
    const card = (await this.list(customerId)).find(({ id }) => id === cardId);
    if (!card) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown card");
    return card;
  }

  /**
   * Detach a card at Stripe.
   *
   * @param customerId The signed-in customer.
   * @param cardId The card.
   * @throws {MedusaError} If the customer has no such card.
   */
  async remove(customerId: string, cardId: string): Promise<void> {
    await this.retrieve(customerId, cardId);
    await this.container.resolve(Modules.PAYMENT).deletePaymentMethods({
      id: cardId,
      provider_id: CARD_PROVIDER,
      data: { id: cardId },
    });
  }

  /** @param customerId A customer. @returns Their account at Stripe, if any. */
  private async accountHolder(customerId: string) {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "customer",
      fields: ["account_holders.*"],
      filters: { id: customerId },
    });
    const [customer] = data as unknown as {
      account_holders?: ({ provider_id: string; data: Record<string, unknown> } | null)[];
    }[];
    return customer?.account_holders?.find((holder) => holder?.provider_id === CARD_PROVIDER);
  }
}
