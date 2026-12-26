import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { runEach } from "../../lib/run-each";
import type AccountsModuleService from "../../modules/accounts/service";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type EventsModuleService from "../../modules/events/service";
import type ReviewsModuleService from "../../modules/reviews/service";
import type { ActivityLog } from "../logs/activity-log";
import type { Emails } from "../notifications/emails";
import type { OrderRetention } from "./order-retention";

interface Dependencies {
  container: MedusaContainer;
  events: EventsModuleService;
  reviews: ReviewsModuleService;
  affiliates: AffiliatesModuleService;
  emails: Pick<Emails, "purge">;
  orders: Pick<OrderRetention, "purge">;
  settings: StoreConfig["retention"];
  logs: Pick<ActivityLog, "purge">;
  accounts: Pick<AccountsModuleService, "deleteSignInThrottles">;
}

const DAY_MS = 86_400_000;
const PAGE = 500;

/** Deletes the data whose period has ended; the store config sets every period. */
export class DataRetention {
  /** @param deps The services that hold the data. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Delete everything that is past its period. Running it again deletes nothing more.
   *
   * @param now The current time.
   * @throws {AggregateError} If some data could not be deleted, once the rest has been.
   */
  async purgeExpired(now: Date = new Date()): Promise<void> {
    const { events, reviews, affiliates, emails, orders, settings, logs, accounts } = this.deps;
    const since = (days: number) => new Date(now.getTime() - days * DAY_MS);
    const before = (days: number) => ({ $lt: since(days) });
    await runEach([
      () => this.purgeEvents(since(settings.eventDays)),
      () => emails.purge(since(settings.emailDays)),
      () => events.deleteInboundWebhooks({ received_at: before(settings.webhookDays) } as never),
      () =>
        events.deletePrivacyRequests({
          requested_at: before(settings.privacyRequestDays),
        } as never),
      () => events.deleteConsentRecords({ recorded_at: before(settings.consentDays) } as never),
      () => reviews.deleteReviewInvites({ expires_at: before(settings.reviewInviteDays) } as never),
      () => affiliates.deleteIssuedCoupons({ expires_at: before(settings.couponDays) } as never),
      () =>
        affiliates.deleteCartAttributions({
          captured_at: before(settings.attributionDays),
        } as never),
      () => this.purgeCarts(since(settings.abandonedCartDays)),
      () => logs.purge({ audit: since(settings.auditLogDays), auth: since(settings.authLogDays) }),
      () => accounts.deleteSignInThrottles({ last_attempt_at: before(1) } as never),
      () => orders.purge(now),
    ]);
  }

  /** @param before Events recorded earlier are deleted, unless one is still being delivered. */
  private async purgeEvents(before: Date): Promise<void> {
    const { events } = this.deps;
    const pending = await events.listEventDeliveries(
      { status: "PENDING" },
      { select: ["event_id"], take: null as never },
    );
    const busy = [...new Set(pending.map((delivery) => delivery.event_id))];
    for (;;) {
      const old = await events.listEventOutboxes(
        { created_at: { $lt: before }, event_id: { $nin: busy } } as never,
        { select: ["event_id"], take: PAGE },
      );
      if (old.length === 0) return;
      await events.deleteEventOutboxes(old.map((row) => row.event_id));
    }
  }

  /** @param before Carts without an order, not changed since then, are deleted. */
  private async purgeCarts(before: Date): Promise<void> {
    const { container } = this.deps;
    const query = container.resolve(ContainerRegistrationKeys.QUERY);
    for (;;) {
      const { data } = await query.graph({
        entity: "cart",
        fields: ["id", "payment_collection.id"],
        filters: { completed_at: null, updated_at: { $lt: before } } as never,
        pagination: { take: PAGE },
      });
      if (data.length === 0) return;
      const carts = data as unknown as { id: string; payment_collection?: { id: string } }[];
      const collections = carts.flatMap(({ payment_collection: found }) =>
        found ? [found.id] : [],
      );
      if (collections.length > 0) {
        await container.resolve(Modules.PAYMENT).deletePaymentCollections(collections);
      }
      await container.resolve(Modules.CART).deleteCarts(carts.map(({ id }) => id));
    }
  }
}
