import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import { hashEmail } from "../../lib/crypto";
import { SUBJECT_KEY } from "../../lib/subject";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type EventsModuleService from "../../modules/events/service";
import type CustomerOrdersModuleService from "../../modules/orders/service";
import type ReviewsModuleService from "../../modules/reviews/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { MarketingGateway } from "../events/ports";
import type { Emails } from "../notifications/emails";
import type { SignedLinks } from "../orders/order-links";
import type { SavedCards } from "../payments/saved-cards";
import type { ReviewDesk } from "../reviews/review-desk";

export type PrivacyRequestKind = "EXPORT" | "ERASE";

interface Dependencies {
  container: MedusaContainer;
  events: EventsModuleService;
  customerOrders: CustomerOrdersModuleService;
  reviews: ReviewsModuleService;
  reviewDesk: Pick<ReviewDesk, "remove">;
  affiliates: AffiliatesModuleService;
  marketing: MarketingGateway | null;
  emails: Pick<Emails, "send" | "forget" | "purge">;
  cards: Pick<SavedCards, "list" | "remove">;
  links: SignedLinks;
  alerts: Pick<OperatorAlerts, "raise">;
  storeName: string;
  signingSecret: string;
}

const LINK_DAYS = 2;
const DAY_MS = 86_400_000;
const PAGE = 500;

/** Days each kind of data is kept after it stops being useful. */
const RETENTION_DAYS = {
  emails: 30,
  outbox: 30,
  webhooks: 30,
  reviewInvites: 30,
  coupons: 90,
  cartAttributions: 90,
  privacyRequests: 3 * 365,
  consents: 5 * 365,
} as const;

/** Lets people export or erase their data, and deletes what is no longer needed. */
export class PrivacyService {
  /** @param deps The services that hold personal data. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Open a request and send its confirmation link. The answer never tells whether the
   * email is known.
   *
   * @param email The email of the person.
   * @param kind What they ask for.
   * @param locale The language of the email.
   */
  async request(email: string, kind: PrivacyRequestKind, locale: string): Promise<void> {
    const { events, emails, links, signingSecret, storeName } = this.deps;
    const address = email.trim().toLowerCase();
    const request = await events.createPrivacyRequests({
      email_hash: hashEmail(address, signingSecret),
      kind,
      requested_at: new Date(),
    });
    await emails.send({
      template: "privacy_confirm",
      to: address,
      locale,
      idempotencyKey: `privacy:${request.id}`,
      data: {
        store_name: storeName,
        kind,
        confirm_url: links.link(
          locale,
          "privacy-request",
          "privacy-request",
          `${request.id} ${address}`,
          LINK_DAYS,
        ),
      },
    });
  }

  /**
   * Carry out a request confirmed from the email.
   *
   * @param token The signed token of the link.
   * @returns The kind of request and the exported data, or null when the token is not valid.
   */
  async confirm(
    token: string,
  ): Promise<{ kind: PrivacyRequestKind; data: Record<string, unknown> | null } | null> {
    const { links, events } = this.deps;
    const [requestId, email] = links.verify("privacy-request", token)?.split(" ") ?? [];
    if (!requestId || !email) return null;
    const [request] = await events.listPrivacyRequests({ id: requestId });
    if (!request) return null;
    const verifiedAt = new Date();
    const data = request.kind === "EXPORT" ? await this.export(email) : null;
    if (request.kind === "ERASE" && !request.completed_at) await this.erase(email);
    await events.updatePrivacyRequests({
      id: request.id,
      verified_at: request.verified_at ?? verifiedAt,
      completed_at: new Date(),
    });
    return { kind: request.kind, data };
  }

  /**
   * Gather everything the store knows about a person.
   *
   * @param email The person's email.
   * @returns The data, ready to be downloaded as JSON.
   */
  async export(email: string): Promise<Record<string, unknown>> {
    const { events, customerOrders, reviews, affiliates } = this.deps;
    const person = await this.find(email);
    const { data: orders } = await this.query().graph({
      entity: "order",
      fields: [
        "display_id",
        "created_at",
        "status",
        "total",
        "currency_code",
        "email",
        "items.title",
        "items.quantity",
        "items.unit_price",
        "shipping_address.*",
        "billing_address.*",
      ],
      filters: { id: person.orderIds },
    });
    return {
      email,
      customers: person.customers.map(({ metadata: _metadata, ...customer }) => customer),
      orders: person.orderIds.length > 0 ? orders : [],
      withdrawals: await customerOrders.listWithdrawalStatements(
        { order_id: person.orderIds },
        { relations: ["lines"] },
      ),
      subscriptions: await customerOrders.listSubscriptions(
        { customer_id: person.customerIds },
        { relations: ["renewals"] },
      ),
      reviews: await reviews.listReviews(
        { order_line_item_id: person.lineIds },
        { relations: ["photos"] },
      ),
      consents: await events.listConsentRecords(person.ownership as never),
      events: await events.listEventOutboxes(person.ownership as never),
      coupons: await affiliates.listIssuedCoupons({ recipient_email: email }),
      affiliate: await affiliates.listAffiliates(
        { contact_email: email },
        { relations: ["commissions", "payouts"] },
      ),
    };
  }

  /**
   * Erase a person's data. Orders and withdrawals are kept for as long as the law requires.
   *
   * @param email The person's email.
   */
  async erase(email: string): Promise<void> {
    const { container, events, customerOrders, reviews, reviewDesk, affiliates } = this.deps;
    const person = await this.find(email);

    await this.deps.marketing?.erase(email);
    const outbox = await events.listEventOutboxes(person.ownership as never, {
      take: null as never,
    });
    if (outbox.length > 0) await events.deleteEventOutboxes(outbox.map((row) => row.event_id));
    const consents = person.customerIds.length
      ? await events.listConsentRecords({ customer_id: person.customerIds })
      : [];
    if (consents.length > 0) {
      await events.updateConsentRecords(consents.map(({ id }) => ({ id, customer_id: null })));
    }
    const written = await reviews.listReviews({ order_line_item_id: person.lineIds });
    await reviewDesk.remove(written.map((review) => review.id));
    const coupons = await affiliates.listIssuedCoupons({ recipient_email: email });
    if (coupons.length > 0) {
      await affiliates.updateIssuedCoupons(
        coupons.map(({ promotion_id }) => ({ promotion_id, recipient_email: "" })),
      );
    }
    for (const { id } of await customerOrders.listSubscriptions({
      customer_id: person.customerIds,
    })) {
      await customerOrders.cancelSubscription(id);
    }

    for (const customerId of person.customerIds) {
      for (const card of await this.deps.cards.list(customerId)) {
        await this.deps.cards.remove(customerId, card.id);
      }
    }
    await this.deps.emails.forget(email);

    const carts = container.resolve(Modules.CART);
    const open = await carts.listCarts({ ...person.purchases, completed_at: null } as never, {
      select: ["id"],
    });
    if (open.length > 0) await carts.deleteCarts(open.map((cart) => cart.id));
    await this.anonymizeCustomers(person.customers);

    if ((await affiliates.listAffiliates({ contact_email: email })).length > 0) {
      await this.deps.alerts.raise({
        title: "An affiliate asked to be erased",
        description: "Pay the balance, then close and anonymize the affiliate",
      });
    }
  }

  /**
   * Delete the data whose retention has ended.
   *
   * @param now The current time.
   */
  async purgeExpired(now: Date = new Date()): Promise<void> {
    const { events, reviews, affiliates, emails } = this.deps;
    const before = (days: number) => ({ $lt: new Date(now.getTime() - days * DAY_MS) });
    const pending = await events.listEventDeliveries(
      { status: "PENDING" },
      { select: ["event_id"], take: null as never },
    );
    const busy = new Set(pending.map((delivery) => delivery.event_id));
    for (;;) {
      const old = await events.listEventOutboxes(
        { created_at: before(RETENTION_DAYS.outbox), event_id: { $nin: [...busy] } } as never,
        { select: ["event_id"], take: PAGE },
      );
      if (old.length === 0) break;
      await events.deleteEventOutboxes(old.map((row) => row.event_id));
    }
    await emails.purge(new Date(now.getTime() - RETENTION_DAYS.emails * DAY_MS));
    await events.deleteInboundWebhooks({ received_at: before(RETENTION_DAYS.webhooks) } as never);
    await events.deletePrivacyRequests({
      requested_at: before(RETENTION_DAYS.privacyRequests),
    } as never);
    await events.deleteConsentRecords({ recorded_at: before(RETENTION_DAYS.consents) } as never);
    await reviews.deleteReviewInvites({
      expires_at: before(RETENTION_DAYS.reviewInvites),
    } as never);
    await affiliates.deleteIssuedCoupons({ expires_at: before(RETENTION_DAYS.coupons) } as never);
    await affiliates.deleteCartAttributions({
      captured_at: before(RETENTION_DAYS.cartAttributions),
    } as never);
  }

  /**
   * Find everything that belongs to an email.
   *
   * @param email The email.
   * @returns The customers, orders, order lines, and filters on carts and pseudonymous data.
   */
  private async find(email: string) {
    const customers = await this.deps.container
      .resolve(Modules.CUSTOMER)
      .listCustomers({ email }, { relations: ["addresses"], take: PAGE });
    const customerIds = customers.map((customer) => customer.id);
    // An order keeps the email as it was typed; its customer has it in lower case.
    const purchases = { $or: [{ email }, { customer_id: customerIds }] };
    const { data } = await this.query().graph({
      entity: "order",
      fields: ["id", "metadata", "items.id"],
      filters: purchases as never,
    });
    const orders = data as unknown as {
      id: string;
      metadata?: Record<string, unknown> | null;
      items: { id: string }[];
    }[];
    const subjectIds = [...customers, ...orders].flatMap(({ metadata }) => {
      const subject = metadata?.[SUBJECT_KEY];
      return typeof subject === "string" ? [subject] : [];
    });
    return {
      customers,
      customerIds,
      purchases,
      orderIds: orders.map((order) => order.id),
      lineIds: orders.flatMap((order) => order.items.map((item) => item.id)),
      ownership: { $or: [{ customer_id: customerIds }, { subject_id: subjectIds }] },
    };
  }

  /**
   * Remove the identity of customer records, and their sign-in.
   *
   * @param customers The records.
   */
  private async anonymizeCustomers(
    customers: { id: string; has_account: boolean; addresses?: { id: string }[] }[],
  ): Promise<void> {
    const { container } = this.deps;
    const service = container.resolve(Modules.CUSTOMER);
    const auth = container.resolve(Modules.AUTH);
    for (const customer of customers) {
      const addressIds = (customer.addresses ?? []).map((address) => address.id);
      if (addressIds.length > 0) await service.deleteCustomerAddresses(addressIds);
      await service.updateCustomers(customer.id, {
        email: `${customer.id}@erased.invalid`,
        first_name: null,
        last_name: null,
        company_name: null,
        phone: null,
        metadata: null,
      } as never);
      if (!customer.has_account) continue;
      const identities = await auth.listAuthIdentities({
        app_metadata: { customer_id: customer.id },
      } as never);
      if (identities.length > 0) await auth.deleteAuthIdentities(identities.map(({ id }) => id));
    }
  }

  /** @returns Medusa's query engine. */
  private query() {
    return this.deps.container.resolve(ContainerRegistrationKeys.QUERY);
  }
}
