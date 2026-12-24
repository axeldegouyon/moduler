import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type {
  ContactResolver,
  EventProperties,
  MarketingGateway,
  StoreConfig,
} from "@moduler/config";
import { runEach } from "../../lib/run-each";
import { stableUuid, subjectOf } from "../../lib/subject";
import type EventsModuleService from "../../modules/events/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { EventPublisher } from "../events/event-publisher";
import type { ConsentChecker } from "../events/ports";
import type { MarketingProfiles } from "../marketing/marketing-profiles";
import { CART_KIND } from "../payments/account-carts";
import type { CouponIssuer } from "../promotions/coupon-issuer";
import type { OrderReader, StoreOrder } from "../store/order-reader";

const HOUR = 3_600_000;
const DAY = 24 * HOUR;
/** How late an event may be: longer than an outage, short enough not to surprise anyone. */
const GRACE = 2 * DAY;
const PAGE = 200;

interface OpenCart {
  id: string;
  email: string;
  currency_code: string;
  customer_id: string | null;
  metadata: Record<string, unknown> | null;
  /** Medusa returns amounts as big number objects. */
  total: unknown;
  updated_at: string | Date;
  items: {
    product_id: string | null;
    variant_id: string | null;
    quantity: unknown;
    unit_price: unknown;
  }[];
}

interface Dependencies {
  container: MedusaContainer;
  events: Pick<EventPublisher, "publish">;
  store: Pick<EventsModuleService, "listEventOutboxes">;
  consent: ConsentChecker;
  supply: Pick<SupplyModuleService, "listOrderStageEvents">;
  alerts: Pick<OperatorAlerts, "raise">;
  contacts: ContactResolver;
  coupons: Pick<CouponIssuer, "issueSingleUse">;
  orders: Pick<OrderReader, "list">;
  marketing: MarketingGateway | null;
  profiles: Pick<MarketingProfiles, "setOptIn">;
  config: Pick<StoreConfig, "lifecycle" | "flags">;
}

/**
 * Emits the events that marketing journeys start from. Every event has an id computed
 * from what it is about, so running a check twice never emits it twice.
 */
export class LifecycleScheduler {
  /** @param deps Where carts, orders and events are read, and events published. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Emit the reminders due for carts left with an email and no order.
   *
   * @param now The current time.
   */
  async abandonedCarts(now: Date = new Date()): Promise<void> {
    const { abandonedCartHours, lostCartDays } = this.settings;
    const reminders: (() => Promise<void>)[] = [];
    const query = this.deps.container.resolve(ContainerRegistrationKeys.QUERY);
    for (let skip = 0; ; skip += PAGE) {
      const { data } = await query.graph({
        entity: "cart",
        fields: [
          "id",
          "email",
          "currency_code",
          "customer_id",
          "metadata",
          "total",
          "updated_at",
          "items.product_id",
          "items.variant_id",
          "items.quantity",
          "items.unit_price",
        ],
        filters: {
          completed_at: null,
          email: { $ne: null },
          updated_at: {
            $lte: new Date(now.getTime() - abandonedCartHours[0] * HOUR),
            $gte: new Date(now.getTime() - lostCartDays * DAY - GRACE),
          },
        } as never,
        pagination: { take: PAGE, skip, order: { id: "ASC" } },
      });
      const open = (data as unknown as OpenCart[]).filter(
        (cart) => cart.items.length > 0 && !cart.metadata?.[CART_KIND],
      );
      reminders.push(...open.map((cart) => () => this.remindCart(cart, now)));
      if (data.length < PAGE) break;
    }
    await runEach(reminders);
  }

  /**
   * Emit what a cart's age calls for: the reminder of its step, or its loss.
   *
   * @param cart The cart.
   * @param now The current time.
   */
  private async remindCart(cart: OpenCart, now: Date): Promise<void> {
    const { abandonedCartHours, lostCartDays, couponTemplates } = this.settings;
    const age = now.getTime() - new Date(cart.updated_at).getTime();
    const subject = { subjectId: subjectOf(cart.metadata, cart.id), customerId: cart.customer_id };
    const priced = {
      cart_id: cart.id,
      value: Number(cart.total),
      currency: cart.currency_code,
    };
    if (age >= lostCartDays * DAY) {
      await this.deps.events.publish({
        ...subject,
        name: "cart.lost",
        eventId: stableUuid(`cart.lost:${cart.id}`),
        properties: priced,
      });
      return;
    }
    const step = abandonedCartHours.filter((hours) => age >= hours * HOUR).length as 1 | 2 | 3;
    const eventId = stableUuid(`cart.abandoned:${cart.id}:${step}`);
    if (await this.isKnown(eventId)) return;
    const reason = `cart.abandoned:${cart.id}`;
    await this.deps.events.publish({
      ...subject,
      name: "cart.abandoned",
      eventId,
      properties: {
        ...priced,
        step,
        coupon_code:
          step === 3
            ? await this.coupon(couponTemplates.cartAbandoned, cart.email, subject, reason)
            : undefined,
        items: cart.items.flatMap((item) =>
          item.product_id && item.variant_id
            ? {
                product_id: item.product_id,
                variant_id: item.variant_id,
                quantity: Number(item.quantity),
                unit_price: Number(item.unit_price),
              }
            : [],
        ) satisfies EventProperties<"cart.abandoned">["items"],
      },
    });
  }

  /**
   * Emit an event for known visitors who viewed a product and added nothing to a cart.
   *
   * @param now The current time.
   */
  async abandonedBrowsing(now: Date = new Date()): Promise<void> {
    const { store, consent, contacts, events } = this.deps;
    const until = now.getTime() - this.settings.browseAbandonedHours * HOUR;
    const views = await store.listEventOutboxes(
      {
        name: "product.viewed",
        occurred_at: { $gte: new Date(until - GRACE), $lte: new Date(until) },
      },
      { order: { occurred_at: "ASC" } },
    );
    if (views.length === 0) return;
    const subjects = [...new Set(views.map((view) => view.subject_id))];
    const [bought, asked] = await Promise.all([
      store.listEventOutboxes({
        subject_id: subjects,
        name: ["cart.updated", "checkout.started", "order.placed"],
        occurred_at: { $gte: views[0].occurred_at },
      }),
      store.listEventOutboxes({
        subject_id: subjects,
        name: "product.browse_abandoned",
        occurred_at: { $gte: new Date(now.getTime() - this.settings.browseRepeatDays * DAY) },
      }),
    ]);
    const done = new Set(asked.map((event) => `${event.subject_id}|${productOf(event)}`));
    const lastEngaged = new Map<string, Date>();
    for (const { subject_id, occurred_at } of bought) {
      const known = lastEngaged.get(subject_id);
      if (!known || occurred_at > known) lastEngaged.set(subject_id, occurred_at);
    }
    for (const view of views) {
      const productId = productOf(view);
      const key = `${view.subject_id}|${productId}`;
      const engagedAt = lastEngaged.get(view.subject_id);
      if ((engagedAt && engagedAt >= view.occurred_at) || done.has(key)) continue;
      done.add(key);
      const subject = { subjectId: view.subject_id, customerId: view.customer_id };
      const event = {
        ...subject,
        name: "product.browse_abandoned" as const,
        eventId: stableUuid(`product.browse_abandoned:${view.event_id}`),
        properties: { product_id: productId },
      };
      if (!(await consent.allows(subject, "MARKETING"))) continue;
      const known = await contacts.resolve({ ...event, schemaVersion: 1, occurredAt: now });
      if (known) await events.publish(event);
    }
  }

  /**
   * Emit what follows a delivery: the review request, then the next purchase.
   *
   * @param now The current time.
   */
  async afterDelivery(now: Date = new Date()): Promise<void> {
    const { reviewRequestDays, repurchaseDays } = this.settings;
    if (this.deps.config.flags.reviews) {
      await this.sinceDelivery(now, reviewRequestDays, async (order) => {
        await this.deps.events.publish({
          name: "review.requested",
          eventId: stableUuid(`review.requested:${order.id}`),
          subjectId: order.subjectId,
          customerId: order.customerId,
          properties: { order_id: order.id, order_number: order.number },
        });
      });
    }
    await this.sinceDelivery(now, repurchaseDays, async (order) => {
      await this.deps.events.publish({
        name: "order.cross_sell_due",
        eventId: stableUuid(`order.cross_sell_due:${order.id}`),
        subjectId: order.subjectId,
        customerId: order.customerId,
        properties: {
          order_id: order.id,
          order_number: order.number,
          product_ids: order.productIds,
        },
      });
    });
  }

  /**
   * Emit an event for customers who stopped buying, then a second one with a code.
   *
   * @param now The current time.
   */
  async inactiveCustomers(now: Date = new Date()): Promise<void> {
    const { inactivityDays, inactivityOfferDays, couponTemplates } = this.settings;
    const { orders, events } = this.deps;
    for (const step of [1, 2] as const) {
      const days = inactivityDays + (step === 2 ? inactivityOfferDays : 0);
      const end = now.getTime() - days * DAY;
      const last = await orders.list({
        status: ["pending", "completed"],
        created_at: { $gte: new Date(end - GRACE), $lte: new Date(end) },
      });
      for (const order of last) {
        const eventId = stableUuid(`customer.inactive:${order.id}:${step}`);
        if (!order.email || (await this.isKnown(eventId))) continue;
        const later = await orders.list(
          {
            // The email is kept as it was typed, so the customer also counts.
            $or: [
              { email: order.email },
              ...(order.customerId ? [{ customer_id: order.customerId }] : []),
            ],
            created_at: { $gt: order.createdAt },
          },
          { take: 1 },
        );
        if (later.length > 0) continue;
        const subject = { subjectId: order.subjectId, customerId: order.customerId };
        await events.publish({
          ...subject,
          name: "customer.inactive",
          eventId,
          properties: {
            step,
            coupon_code:
              step === 2
                ? await this.coupon(
                    couponTemplates.customerInactive,
                    order.email,
                    subject,
                    `customer.inactive:${order.id}`,
                  )
                : undefined,
          },
        });
      }
    }
  }

  /**
   * Stop campaigns to contacts who have not opened any for the store's period.
   *
   * @param now The current time.
   */
  async suppressUnengaged(now: Date = new Date()): Promise<void> {
    const { marketing, container, profiles, events } = this.deps;
    if (!marketing) return;
    const since = new Date(now.getTime() - this.settings.suppressAfterDays * DAY);
    const customers = container.resolve(Modules.CUSTOMER);
    let cursor = "";
    for (;;) {
      const page = await customers.listCustomers(
        {
          id: { $gt: cursor },
          metadata: { marketing_opt_in: true },
          created_at: { $lt: since },
        } as never,
        { take: PAGE, order: { id: "ASC" } },
      );
      if (page.length === 0) return;
      cursor = page.at(-1)!.id;
      const unengaged = await marketing.listUnengaged(
        page
          // Someone who agreed again recently gets a full period.
          .filter(({ metadata }) => new Date(String(metadata?.marketing_opt_in_at ?? 0)) < since)
          .map((customer) => customer.email),
        since,
      );
      for (const email of unengaged) {
        const customer = page.find((candidate) => candidate.email === email)!;
        await profiles.setOptIn(email, false);
        await events.publish({
          name: "contact.suppressed",
          subjectId: subjectOf(customer.metadata, customer.id),
          customerId: customer.id,
          properties: { reason: "no_engagement" },
        });
      }
    }
  }

  /** The delays of the store. */
  private get settings() {
    return this.deps.config.lifecycle;
  }

  /** @param eventId An event. @returns True when it was already emitted. */
  private async isKnown(eventId: string): Promise<boolean> {
    const known = await this.deps.store.listEventOutboxes({ event_id: eventId }, { take: 1 });
    return known.length > 0;
  }

  /**
   * Run something for each order delivered a number of days ago.
   *
   * @param now The current time.
   * @param days How long ago.
   * @param emit What to do with the order.
   */
  private async sinceDelivery(
    now: Date,
    days: number,
    emit: (order: StoreOrder) => Promise<void>,
  ): Promise<void> {
    const { supply, orders } = this.deps;
    const end = now.getTime() - days * DAY;
    // Read from the supplier orders, because events are deleted long before some of these delays.
    const delivered = await supply.listOrderStageEvents(
      {
        stage: "DELIVERED",
        occurred_at: { $gte: new Date(end - GRACE), $lte: new Date(end) },
      } as never,
      { relations: ["supplier_order"] },
    );
    if (delivered.length === 0) return;
    const ids = delivered.map(({ supplier_order }) => supplier_order.order_id);
    for (const order of await orders.list({ id: ids, status: ["pending", "completed"] })) {
      await emit(order);
    }
  }

  /**
   * Issue the code of an offer, only to people who agreed to receive offers.
   *
   * @param template The promotion to copy, if the store has one.
   * @param email Who receives it.
   * @param subject Whose consent counts.
   * @param reason Why it is issued.
   * @returns The code, if any; an offer that cannot be made never stops the reminder.
   */
  private async coupon(
    template: string | undefined,
    email: string,
    subject: { subjectId: string; customerId: string | null },
    reason: string,
  ): Promise<string | undefined> {
    const { consent, coupons, alerts } = this.deps;
    if (!template || !(await consent.allows(subject, "MARKETING"))) return undefined;
    try {
      const { couponValidDays } = this.settings;
      return await coupons.issueSingleUse(template, email, reason, couponValidDays);
    } catch (error) {
      await alerts.raise({
        title: "A reminder was sent without its code",
        description: `Promotion ${template}: ${(error as Error).message}`,
      });
      return undefined;
    }
  }
}

/** @param event A product event. @returns The product it is about. */
function productOf(event: { properties: unknown }): string {
  return (event.properties as { product_id: string }).product_id;
}
