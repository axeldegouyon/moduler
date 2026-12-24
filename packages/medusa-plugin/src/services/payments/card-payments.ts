import {
  completeCartWorkflow,
  createPaymentCollectionForCartWorkflow,
  createPaymentSessionsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, MedusaError, Modules } from "@medusajs/framework/utils";
import { CARD_PROVIDER } from "./saved-cards";

const LOCK_TIMEOUT_S = 30;
/** Statuses of a session that already holds money, or waits for the customer. */
const USABLE = ["authorized", "captured", "requires_more"];

interface Session {
  id: string;
  provider_id: string;
  status: string;
  amount: unknown;
  data: {
    status?: string;
    client_secret?: string;
    payment_method?: string | { id: string } | null;
    last_payment_error?: { code?: string; decline_code?: string } | null;
  } | null;
}

/** The order was placed, or the bank wants the customer to confirm in the browser. */
export type CardPaymentResult =
  { status: "PAID"; orderId: string } | { status: "CONFIRMATION_REQUIRED"; clientSecret: string };

/** Raised when a card is refused. The code comes from the bank or Stripe. */
export class CardRefusedError extends MedusaError {
  /** @param reason Why, as a code. */
  constructor(readonly reason: string) {
    super(MedusaError.Types.PAYMENT_AUTHORIZATION_ERROR, `The card was refused: ${reason}`, reason);
  }
}

/** Pays a cart with a card saved before, and places its order. */
export class CardPayments {
  /** @param container Medusa's container. */
  constructor(private readonly container: MedusaContainer) {}

  /**
   * Pay a cart. The money is only held here; it is captured with the order. Calling it again
   * for the same cart, at the same time or later, never charges twice.
   *
   * @param cartId The cart.
   * @param card The customer, their card, and whether they are absent (a subscription).
   * @returns The order, or what the customer must confirm.
   * @throws {CardRefusedError} If the card is refused.
   */
  async pay(
    cartId: string,
    card: { customerId: string; paymentMethodId: string; offSession?: boolean },
  ): Promise<CardPaymentResult> {
    return this.container
      .resolve(Modules.LOCKING)
      .execute(`moduler:pay:${cartId}`, () => this.payAlone(cartId, card), {
        timeout: LOCK_TIMEOUT_S,
      });
  }

  /**
   * Tell whether a payment was already started for a cart.
   *
   * @param cartId The cart.
   * @returns True when starting another cart could charge the customer twice.
   */
  async isStarted(cartId: string): Promise<boolean> {
    const { completed, session } = await this.read(cartId);
    return completed || (session !== undefined && USABLE.includes(session.status));
  }

  /** @param cartId The cart. @param card The card. @returns The result; the caller holds the lock. */
  private async payAlone(
    cartId: string,
    card: { customerId: string; paymentMethodId: string; offSession?: boolean },
  ): Promise<CardPaymentResult> {
    const { completed, collectionId, session } = await this.read(cartId);
    if (completed) return this.complete(cartId);
    const usable = session && USABLE.includes(session.status);
    if (!usable || methodOf(session) !== card.paymentMethodId) {
      await this.start(cartId, collectionId, card);
    }
    return this.complete(cartId);
  }

  /**
   * Ask Stripe to hold the money.
   *
   * @param cartId The cart.
   * @param collectionId Its payment collection, if it has one.
   * @param card The card.
   * @throws {CardRefusedError} If the card is refused.
   */
  private async start(
    cartId: string,
    collectionId: string | undefined,
    card: { customerId: string; paymentMethodId: string; offSession?: boolean },
  ): Promise<void> {
    let paymentCollectionId = collectionId;
    if (!paymentCollectionId) {
      const { result } = await createPaymentCollectionForCartWorkflow(this.container).run({
        input: { cart_id: cartId },
      });
      paymentCollectionId = result.id;
    }
    const { result } = await createPaymentSessionsWorkflow(this.container).run({
      input: {
        payment_collection_id: paymentCollectionId,
        provider_id: CARD_PROVIDER,
        customer_id: card.customerId,
        data: {
          payment_method: card.paymentMethodId,
          confirm: true,
          capture_method: "manual",
          automatic_payment_methods: { enabled: true, allow_redirects: "never" },
          ...(card.offSession && { off_session: true }),
        },
      },
    });
    assertAccepted(result as unknown as Session);
  }

  /**
   * Place the order of a cart whose payment was started.
   *
   * @param cartId The cart.
   * @returns The order, or what the customer must confirm.
   */
  private async complete(cartId: string): Promise<CardPaymentResult> {
    const { completed, session } = await this.read(cartId);
    if (!completed && session?.status === "requires_more") {
      // The customer may have confirmed since: Stripe knows, the stored status does not.
      const payment = await this.container
        .resolve(Modules.PAYMENT)
        .authorizePaymentSession(session.id, {})
        .catch(() => null);
      if (!payment) {
        const current = (await this.read(cartId)).session ?? session;
        assertAccepted(current);
        return { status: "CONFIRMATION_REQUIRED", clientSecret: current.data!.client_secret! };
      }
    }
    const { result } = await completeCartWorkflow(this.container).run({ input: { id: cartId } });
    return { status: "PAID", orderId: result.id };
  }

  /** @param cartId The cart. @returns What is known of its payment. */
  private async read(cartId: string) {
    const { data } = await this.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: ["completed_at", "payment_collection.id", "payment_collection.payment_sessions.*"],
      filters: { id: cartId },
    });
    const [cart] = data as unknown as {
      completed_at: string | null;
      payment_collection?: { id: string; payment_sessions?: Session[] } | null;
    }[];
    if (!cart) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown cart");
    return {
      completed: Boolean(cart.completed_at),
      collectionId: cart.payment_collection?.id,
      session: cart.payment_collection?.payment_sessions?.find(
        (session) => session.provider_id === CARD_PROVIDER,
      ),
    };
  }
}

/** @param session A payment session. @returns The card it uses. */
export function methodOf(session: Pick<Session, "data">): string | null {
  const method = session.data?.payment_method;
  return typeof method === "object" ? (method?.id ?? null) : (method ?? null);
}

/** @param session A new session. @throws {CardRefusedError} If the card was refused. */
function assertAccepted(session: Session): void {
  const error = session.data?.last_payment_error;
  if (error) throw new CardRefusedError(error.decline_code ?? error.code ?? "card_declined");
  if (!USABLE.includes(session.status)) throw new CardRefusedError("not_authorized");
}
