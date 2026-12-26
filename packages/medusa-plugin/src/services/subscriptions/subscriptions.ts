import {
  addToCartWorkflow,
  createCustomerAddressesWorkflow,
  updateCartWorkflow,
  updateProductsWorkflow,
} from "@medusajs/medusa/core-flows";
import type { MedusaContainer } from "@medusajs/framework/types";
import {
  ContainerRegistrationKeys,
  MedusaError,
  Modules,
  QueryContext,
} from "@medusajs/framework/utils";
import {
  type StoreConfig,
  SUBSCRIPTION_INTERVALS_KEY,
  subscriptionIntervalsOf,
} from "@modulerjs/config";
import { cents } from "../../lib/money";
import { subjectOf } from "../../lib/subject";
import { assertLeavesNotice } from "../../modules/subscriptions/domain/intervals";
import { addDays } from "../../modules/subscriptions/domain/renewal";
import type SubscriptionsModuleService from "../../modules/subscriptions/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { EventPublisher } from "../events/event-publisher";
import { copyAddress } from "../payments/account-carts";
import { methodOf } from "../payments/card-payments";
import { CARD_PROVIDER, type SavedCards } from "../payments/saved-cards";
import type { ShippingQuoteService } from "../supply/shipping-quotes";
import type { SubscriptionNotices } from "./subscription-notices";

const INTERVAL_KEY = "subscription_interval_days";
const MANDATE_KEY = "subscription_mandate";

export type SubscriptionRecord = Awaited<
  ReturnType<SubscriptionsModuleService["retrieveSubscription"]>
>;

export interface SubscriptionView {
  id: string;
  status: string;
  title: string;
  variant_id: string;
  quantity: number;
  interval_days: number;
  /** The intervals the store offers for this product now; empty when it offers none. */
  intervals_days: number[];
  next_renewal_on: string | null;
  /** The next delivery is the last one, unless the customer chooses an interval still offered. */
  is_last_delivery: boolean;
  amount: number;
  currency_code: string;
  shipping_address_id: string;
  card_id: string;
}

interface Mandate {
  text: string;
  version: string;
  at: string;
}

interface Dependencies {
  container: MedusaContainer;
  store: SubscriptionsModuleService;
  supply: SupplyModuleService;
  quotes: Pick<ShippingQuoteService, "quote" | "availableMethods">;
  cards: Pick<SavedCards, "retrieve">;
  events: Pick<EventPublisher, "publish">;
  notices: SubscriptionNotices;
  config: Pick<StoreConfig, "subscriptions" | "flags" | "defaultLocale">;
}

/** Everything a customer does with a subscription. Charging it is done by the renewals. */
export class Subscriptions {
  /** @param deps The services it coordinates. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Add a product to a cart as a subscription.
   *
   * @param customerId The signed-in customer.
   * @param input The cart, the product, how many and how often.
   * @throws {MedusaError} If the store does not offer this subscription.
   */
  async addToCart(
    customerId: string,
    input: { cartId: string; variantId: string; quantity: number; intervalDays: number },
  ): Promise<void> {
    const { container, config } = this.deps;
    const [cart] = await container.resolve(Modules.CART).listCarts({ id: input.cartId });
    if (cart?.customer_id !== customerId) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown cart");
    }
    if (!config.flags.subscriptions) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This store has no subscriptions");
    }
    const { price, intervalsDays } = await this.priceOf(
      input.variantId,
      input.quantity,
      cart.currency_code,
      cart.region_id!,
    );
    if (intervalsDays.length === 0) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This product has no subscription");
    }
    assertOffered(input.intervalDays, intervalsDays);
    await addToCartWorkflow(container).run({
      input: {
        cart_id: input.cartId,
        items: [
          {
            variant_id: input.variantId,
            quantity: input.quantity,
            unit_price: price,
            metadata: { [INTERVAL_KEY]: input.intervalDays },
          },
        ],
      },
    });
  }

  /**
   * Record that the customer agreed to future automatic charges.
   *
   * @param customerId The signed-in customer.
   * @param cartId Their cart.
   * @param text The exact text they agreed to.
   */
  async agree(customerId: string, cartId: string, text: string): Promise<void> {
    const { container, config } = this.deps;
    const [cart] = await container.resolve(Modules.CART).listCarts({ id: cartId });
    if (cart?.customer_id !== customerId) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown cart");
    }
    const mandate: Mandate = {
      text,
      version: config.subscriptions.mandateVersion,
      at: new Date().toISOString(),
    };
    await updateCartWorkflow(container).run({
      input: { id: cartId, metadata: { ...cart.metadata, [MANDATE_KEY]: mandate } },
    });
  }

  /**
   * Refuse an order that holds a subscription without what later charges need.
   *
   * @param cartId The cart being completed.
   * @throws {MedusaError} If the customer, their agreement or the saved card is missing.
   */
  async assertCartReady(cartId: string): Promise<void> {
    const { data } = await this.deps.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "cart",
      fields: [
        "metadata",
        "customer.has_account",
        "items.metadata",
        "payment_collection.payment_sessions.provider_id",
        "payment_collection.payment_sessions.data",
      ],
      filters: { id: cartId },
    });
    const [cart] = data as unknown as {
      metadata: Record<string, unknown> | null;
      customer: { has_account: boolean } | null;
      items: { metadata: Record<string, unknown> | null }[];
      payment_collection?: {
        payment_sessions?: { provider_id: string; data: Record<string, unknown> | null }[];
      } | null;
    }[];
    if (!cart?.items.some((item) => item.metadata?.[INTERVAL_KEY])) return;
    const refuse = (message: string) => {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, message);
    };
    if (!this.deps.config.flags.subscriptions) refuse("This store has no subscriptions any more");
    if (!cart.customer?.has_account) refuse("Sign in to subscribe");
    if (!cart.metadata?.[MANDATE_KEY]) refuse("Agree to the automatic charges to subscribe");
    const saved = cart.payment_collection?.payment_sessions?.some(
      (session) =>
        session.provider_id === CARD_PROVIDER && session.data?.setup_future_usage === "off_session",
    );
    if (!saved) refuse("A subscription is paid with a card saved for later charges");
  }

  /**
   * Open the subscriptions bought with an order. Running it twice opens them once.
   *
   * @param orderId The order.
   */
  async startFromOrder(orderId: string): Promise<void> {
    const { container, store, events, supply } = this.deps;
    const { data } = await container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "order",
      fields: [
        "id",
        "customer_id",
        "currency_code",
        "metadata",
        "created_at",
        // Medusa computes the totals of shipping methods only with the order's own.
        "total",
        "items.*",
        "shipping_address.*",
        "shipping_methods.data",
        "shipping_methods.total",
        "cart.metadata",
        "payment_collections.payments.data",
      ],
      filters: { id: orderId },
    });
    const [order] = data as unknown as {
      customer_id: string;
      currency_code: string;
      metadata: Record<string, unknown> | null;
      created_at: string;
      items: {
        id: string;
        variant_id: string;
        quantity: unknown;
        unit_price: unknown;
        metadata: Record<string, unknown> | null;
      }[];
      shipping_address: Record<string, string | null>;
      shipping_methods: { data?: { method_code?: string }; total: unknown }[];
      cart?: { metadata: Record<string, unknown> | null } | null;
      payment_collections: { payments: { data: Record<string, unknown> }[] }[];
    }[];
    const lines = (order?.items ?? []).filter((item) => item.metadata?.[INTERVAL_KEY]);
    if (lines.length === 0) return;
    const mandate = (order.metadata?.[MANDATE_KEY] ?? order.cart?.metadata?.[MANDATE_KEY]) as
      Mandate | undefined;
    const card = order.payment_collections
      .flatMap(({ payments }) => payments)
      .map((payment) => methodOf(payment as never))
      .find(Boolean);
    const [method] = await supply.listSupplierShippingMethods({
      supplier_code: order.shipping_methods[0]?.data?.method_code,
      is_active: true,
      supplier: { is_active: true },
    } as never);
    if (!mandate || !card || !method) {
      throw new MedusaError(
        MedusaError.Types.UNEXPECTED_STATE,
        `The subscription of order ${orderId} has no mandate, card or shipping method`,
      );
    }
    const addressId = await this.keepAddress(order.customer_id, order.shipping_address);
    for (const line of lines) {
      const id = `subs_${line.id}`;
      const [known] = await store.listSubscriptions({ id });
      if (known) continue;
      const intervalDays = Number(line.metadata![INTERVAL_KEY]);
      const subscription = await store.createSubscriptions({
        id,
        customer_id: order.customer_id,
        variant_id: line.variant_id,
        shipping_method_id: method.id,
        shipping_address_id: addressId,
        payment_method_ref: card,
        quantity: Number(line.quantity),
        interval_days: intervalDays,
        next_renewal_on: addDays(
          new Date(order.created_at).toISOString().slice(0, 10),
          intervalDays,
        ),
        amount: cents(
          Number(line.unit_price) * Number(line.quantity) +
            Number(order.shipping_methods[0]?.total ?? 0),
        ),
        currency_code: order.currency_code,
        mandate_text: mandate.text,
        mandate_version: mandate.version,
        mandate_at: new Date(mandate.at),
      });
      await events.publish({
        name: "subscription.created",
        subjectId: subjectOf(order.metadata, order.customer_id),
        customerId: order.customer_id,
        properties: {
          subscription_id: subscription.id,
          variant_id: line.variant_id,
          interval_days: intervalDays,
        },
      });
    }
  }

  /**
   * List the subscriptions of a customer.
   *
   * @param customerId The signed-in customer.
   * @param locale The language of the titles.
   * @returns The subscriptions, the newest first.
   */
  async list(customerId: string, locale?: string): Promise<SubscriptionView[]> {
    const rows = await this.deps.store.listSubscriptions(
      { customer_id: customerId },
      { order: { created_at: "DESC" } },
    );
    return this.describeAll(rows, locale);
  }

  /**
   * Find a subscription of a customer.
   *
   * @param id The subscription.
   * @param customerId The signed-in customer.
   * @returns The subscription.
   * @throws {MedusaError} If it is not theirs.
   */
  async own(id: string, customerId: string): Promise<SubscriptionRecord> {
    const [subscription] = await this.deps.store.listSubscriptions({ id, customer_id: customerId });
    if (!subscription) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown subscription");
    return subscription;
  }

  /**
   * Change the interval, quantity, address or card.
   *
   * @param subscription A subscription of the customer.
   * @param changes What changes. Another interval keeps a subscription that was about to end.
   * @throws {MedusaError} If the interval is not offered, or the address or card is not theirs.
   */
  async update(
    subscription: SubscriptionRecord,
    changes: { intervalDays?: number; quantity?: number; addressId?: string; cardId?: string },
  ): Promise<void> {
    const { container, cards, store } = this.deps;
    if (subscription.status === "CANCELLED") {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The subscription is cancelled");
    }
    // The current interval can stay, even when the store no longer offers it.
    const intervalDays =
      changes.intervalDays === subscription.interval_days ? undefined : changes.intervalDays;
    if (intervalDays !== undefined) {
      assertOffered(intervalDays, await this.intervalsOf(subscription.variant_id));
    }
    if (changes.cardId) await cards.retrieve(subscription.customer_id, changes.cardId);
    if (changes.addressId) {
      const [address] = await container.resolve(Modules.CUSTOMER).listCustomerAddresses({
        id: changes.addressId,
        customer_id: subscription.customer_id,
      });
      if (!address) throw new MedusaError(MedusaError.Types.NOT_FOUND, "Unknown address");
    }
    await store.updateSubscriptions({
      id: subscription.id,
      ...(intervalDays && { interval_days: intervalDays, is_ending: false }),
      ...(changes.quantity && { quantity: changes.quantity }),
      ...(changes.addressId && { shipping_address_id: changes.addressId }),
      ...(changes.cardId && { payment_method_ref: changes.cardId }),
    });
  }

  /** @param subscription An active subscription. Skips its next charge. */
  async skip(subscription: SubscriptionRecord): Promise<void> {
    await this.deps.store.skipNextRenewal(subscription.id);
  }

  /** @param subscription An active subscription. Stops its charges until it is resumed. */
  async pause(subscription: SubscriptionRecord): Promise<void> {
    const paused = await this.deps.store.updateSubscriptions({
      selector: { id: subscription.id, status: "ACTIVE" },
      data: { status: "PAUSED" },
    });
    if (paused.length > 0) await this.publish(subscription, "subscription.paused");
  }

  /**
   * Resume a paused subscription. The next charge leaves time for its notice.
   *
   * @param subscription A paused subscription.
   */
  async resume(subscription: SubscriptionRecord): Promise<void> {
    const earliest = addDays(
      new Date().toISOString().slice(0, 10),
      this.deps.config.subscriptions.noticeDays + 1,
    );
    await this.deps.store.updateSubscriptions({
      selector: { id: subscription.id, status: "PAUSED" },
      data: {
        status: "ACTIVE",
        next_renewal_on:
          subscription.next_renewal_on > earliest ? subscription.next_renewal_on : earliest,
      },
    });
  }

  /**
   * Cancel a subscription: nothing is charged after this. The customer gets an email.
   *
   * @param subscription A subscription of the customer.
   */
  async cancel(subscription: SubscriptionRecord): Promise<void> {
    const cancelled = await this.deps.store.cancelSubscription(subscription.id);
    if (cancelled) await this.announceEnd(subscription);
  }

  /** @param subscription A subscription that just ended. Tells the customer and the store's tools. */
  async announceEnd(subscription: SubscriptionRecord): Promise<void> {
    await this.publish(subscription, "subscription.cancelled");
    await this.deps.notices.send(
      "subscription_cancelled",
      subscription,
      `${subscription.id}:cancel`,
    );
  }

  /**
   * Compute what the next renewal costs today.
   *
   * @param subscription A subscription.
   * @returns The unit price, and the total with shipping.
   * @throws {MedusaError} If the product, the address or the shipping method is gone.
   */
  async quote(subscription: SubscriptionRecord): Promise<{ unitPrice: number; total: number }> {
    const { container, supply, quotes } = this.deps;
    const [address] = await container
      .resolve(Modules.CUSTOMER)
      .listCustomerAddresses({ id: subscription.shipping_address_id });
    const country = address?.country_code;
    if (!country) {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "The delivery address was removed");
    }
    const [region] = await container
      .resolve(Modules.REGION)
      .listRegions({ countries: { iso_2: country } } as never);
    const { price, weightG } = await this.priceOf(
      subscription.variant_id,
      subscription.quantity,
      subscription.currency_code,
      region?.id,
    );
    const itemsTotal = price * subscription.quantity;
    const parcel = {
      countryCode: country,
      currencyCode: subscription.currency_code,
      weightG: weightG * subscription.quantity,
      total: itemsTotal,
    };
    const [method] = await supply.listSupplierShippingMethods({
      id: subscription.shipping_method_id,
    });
    const shipping =
      (method && (await quotes.quote(parcel, method.supplier_code))) ??
      (await quotes.availableMethods(parcel))[0];
    if (!shipping) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "No shipping method for this address");
    }
    return { unitPrice: price, total: cents(itemsTotal + shipping.price) };
  }

  /**
   * Describe a subscription for the account page.
   *
   * @param row A subscription.
   * @param locale The language of its title.
   * @returns What the customer sees.
   */
  async describe(row: SubscriptionRecord, locale?: string): Promise<SubscriptionView> {
    const [view] = await this.describeAll([row], locale);
    return view;
  }

  /**
   * Describe subscriptions, reading their products once.
   *
   * @param rows The subscriptions.
   * @param locale The language of the titles; the store's own by default.
   * @returns What the customer sees, in the same order.
   */
  async describeAll(
    rows: SubscriptionRecord[],
    locale: string = this.deps.config.defaultLocale,
  ): Promise<SubscriptionView[]> {
    const variantIds = rows.map((row) => row.variant_id);
    const [titles, intervals] = await Promise.all([
      this.deps.notices.titlesOf(variantIds, locale),
      this.intervalsOfAll(variantIds),
    ]);
    const viewOf = (row: SubscriptionRecord, offered: number[]): SubscriptionView => ({
      id: row.id,
      status: row.status,
      title: titles.get(row.variant_id) ?? "",
      variant_id: row.variant_id,
      quantity: row.quantity,
      interval_days: row.interval_days,
      intervals_days: offered,
      next_renewal_on: row.status === "ACTIVE" ? row.next_renewal_on : null,
      is_last_delivery:
        row.status !== "CANCELLED" && (row.is_ending || !offered.includes(row.interval_days)),
      amount: Number(row.amount),
      currency_code: row.currency_code,
      shipping_address_id: row.shipping_address_id,
      card_id: row.payment_method_ref,
    });
    return rows.map((row) => viewOf(row, intervals.get(row.variant_id) ?? []));
  }

  /**
   * Read how often a product can be delivered.
   *
   * @param variantId A variant of the product.
   * @returns The intervals offered now, in days; empty when the product has no subscription.
   */
  async intervalsOf(variantId: string): Promise<number[]> {
    return (await this.intervalsOfAll([variantId])).get(variantId) ?? [];
  }

  /**
   * Choose how often a product can be delivered. A customer whose interval is removed gets one
   * more delivery, then their subscription ends.
   *
   * @param productId The product.
   * @param intervalsDays The intervals in days; none stops the subscriptions to this product.
   * @throws {MedusaError} If the product is unknown, or an interval is shorter than the notice.
   */
  async offer(productId: string, intervalsDays: number[]): Promise<void> {
    const { container, config } = this.deps;
    assertLeavesNotice(intervalsDays, config.subscriptions.noticeDays);
    const { metadata } = await container.resolve(Modules.PRODUCT).retrieveProduct(productId);
    await updateProductsWorkflow(container).run({
      input: {
        products: [
          { id: productId, metadata: { ...metadata, [SUBSCRIPTION_INTERVALS_KEY]: intervalsDays } },
        ],
      },
    });
  }

  /**
   * Publish an event about a subscription.
   *
   * @param subscription The subscription.
   * @param name The event.
   */
  async publish(
    subscription: SubscriptionRecord,
    name: "subscription.paused" | "subscription.cancelled",
  ): Promise<void> {
    await this.deps.events.publish({
      name,
      subjectId: await this.deps.notices.subjectOf(subscription.customer_id),
      customerId: subscription.customer_id,
      properties: {
        subscription_id: subscription.id,
        variant_id: subscription.variant_id,
        interval_days: subscription.interval_days,
      },
    });
  }

  /**
   * @param variantIds Variants.
   * @returns The intervals offered for the product of each one; none once the store turned
   *   subscriptions off, so that each one ends after a last delivery.
   */
  private async intervalsOfAll(variantIds: string[]): Promise<ReadonlyMap<string, number[]>> {
    if (variantIds.length === 0 || !this.deps.config.flags.subscriptions) return new Map();
    const { data } = await this.deps.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["id", "product.id", "product.metadata"],
      filters: { id: [...new Set(variantIds)] },
    });
    return new Map(
      data.map((variant) => [variant.id, subscriptionIntervalsOf(variant.product?.metadata)]),
    );
  }

  /**
   * Read the subscriber's price of a product.
   *
   * @param variantId The variant.
   * @param quantity How many, for quantity prices.
   * @param currencyCode The currency.
   * @param regionId The region.
   * @returns The unit price after the subscriber's discount.
   * @throws {MedusaError} If the product is not sold any more.
   */
  private async priceOf(
    variantId: string,
    quantity: number,
    currencyCode: string,
    regionId: string | undefined,
  ): Promise<{ price: number; weightG: number; intervalsDays: number[] }> {
    const { data } = await this.deps.container.resolve(ContainerRegistrationKeys.QUERY).graph({
      entity: "variant",
      fields: ["weight", "product.status", "product.metadata", "calculated_price.*"],
      filters: { id: variantId },
      context: {
        calculated_price: QueryContext({
          currency_code: currencyCode,
          region_id: regionId,
          quantity,
        }),
      },
    });
    const [variant] = data as unknown as {
      weight: number | null;
      product: { status: string; metadata: Record<string, unknown> | null };
      calculated_price?: { calculated_amount: number | null } | null;
    }[];
    const amount = variant?.calculated_price?.calculated_amount;
    if (variant?.product.status !== "published" || typeof amount !== "number") {
      throw new MedusaError(MedusaError.Types.NOT_FOUND, "This product is not sold any more");
    }
    return {
      price: cents(amount * (1 - this.deps.config.subscriptions.discountPercent / 100)),
      weightG: variant.weight ?? 0,
      intervalsDays: subscriptionIntervalsOf(variant.product.metadata),
    };
  }

  /**
   * Keep the delivery address of the first order in the customer's account.
   *
   * @param customerId The customer.
   * @param address The address of the order.
   * @returns The id of the saved address.
   */
  private async keepAddress(
    customerId: string,
    address: Record<string, string | null>,
  ): Promise<string> {
    const { container } = this.deps;
    const known = await container
      .resolve(Modules.CUSTOMER)
      .listCustomerAddresses({ customer_id: customerId });
    const wanted = copyAddress(address as never);
    const same = known.find(
      (candidate) => JSON.stringify(copyAddress(candidate as never)) === JSON.stringify(wanted),
    );
    if (same) return same.id;
    const { result } = await createCustomerAddressesWorkflow(container).run({
      input: {
        addresses: [
          { ...wanted, customer_id: customerId, is_default_shipping: known.length === 0 },
        ],
      },
    });
    return result[0].id;
  }
}

/** @param days The interval wanted. @param offered Those of the product. @throws {MedusaError} If it is not one of them. */
function assertOffered(days: number, offered: readonly number[]): void {
  if (offered.includes(days)) return;
  throw new MedusaError(MedusaError.Types.INVALID_DATA, "This interval is not offered");
}
