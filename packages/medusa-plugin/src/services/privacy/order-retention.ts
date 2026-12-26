import type { MedusaContainer } from "@medusajs/framework/types";
import { ContainerRegistrationKeys, Modules } from "@medusajs/framework/utils";
import type { StoreConfig } from "@modulerjs/config";
import { runEach } from "../../lib/run-each";
import type DisputesModuleService from "../../modules/disputes/service";
import type InvoicesModuleService from "../../modules/invoices/service";
import type AffiliatesModuleService from "../../modules/affiliates/service";
import type CustomerOrdersModuleService from "../../modules/orders/service";
import type ReviewsModuleService from "../../modules/reviews/service";
import type SubscriptionsModuleService from "../../modules/subscriptions/service";
import type SupplyModuleService from "../../modules/supply/service";
import type { ReviewDesk } from "../reviews/review-desk";

interface Dependencies {
  container: MedusaContainer;
  supply: SupplyModuleService;
  customerOrders: CustomerOrdersModuleService;
  subscriptionStore: SubscriptionsModuleService;
  reviews: ReviewsModuleService;
  reviewDesk: Pick<ReviewDesk, "remove">;
  affiliates: AffiliatesModuleService;
  invoiceStore: Pick<InvoicesModuleService, "deleteInvoices">;
  disputeStore: Pick<DisputesModuleService, "deletePaymentDisputes">;
  logger: { info(message: string): void };
  settings: StoreConfig["retention"]["orders"];
}

interface ExpiredOrder {
  id: string;
  customer_id: string | null;
  items: { id: string }[];
  cart?: { id: string } | null;
  payment_collections?: ({ id: string } | null)[];
  fulfillments?: ({ id: string } | null)[];
  returns?: ({ id: string } | null)[];
}

const PAGE = 100;

/** Deletes orders once the period the law requires has ended, if the store asks for it. */
export class OrderRetention {
  /** @param deps The services that hold a part of an order. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Delete the orders that have not changed for the store's number of years, with everything
   * that belongs to them, and the subscriptions cancelled as long ago. The commissions stay: they
   * are the accounts of the affiliate, and name nobody else.
   *
   * @param now The current time.
   * @returns How many orders were deleted.
   * @throws {AggregateError} If some orders could not be deleted, once the others have been.
   */
  async purge(now: Date = new Date()): Promise<number> {
    const { automatic, years } = this.deps.settings;
    if (!automatic) return 0;
    const before = new Date(now);
    before.setUTCFullYear(before.getUTCFullYear() - years);
    let deleted = 0;
    let cursor = "";
    const failed: (() => Promise<void>)[] = [];
    for (;;) {
      const page = await this.list(before, cursor);
      if (page.length === 0) break;
      cursor = page.at(-1)!.id;
      for (const order of page) {
        try {
          await this.delete(order);
          deleted += 1;
        } catch (error) {
          failed.push(() => Promise.reject(new Error(`${order.id}: ${(error as Error).message}`)));
        }
      }
    }
    if (deleted > 0) {
      this.deps.logger.info(`${deleted} orders older than ${years} years were deleted`);
    }
    await runEach([() => this.deleteSubscriptions(before), ...failed]);
    return deleted;
  }

  /** @param before Subscriptions cancelled before then are deleted, with their mandate. */
  private async deleteSubscriptions(before: Date): Promise<void> {
    const { subscriptionStore } = this.deps;
    const ended = await subscriptionStore.listSubscriptions(
      { status: "CANCELLED", cancelled_at: { $lt: before } } as never,
      { select: ["id"], take: null as never },
    );
    if (ended.length === 0) return;
    const ids = idsOf(ended);
    await subscriptionStore.deleteSubscriptionRenewals({ subscription_id: ids } as never);
    await subscriptionStore.deleteSubscriptions(ids);
  }

  /** @param before The last change. @param cursor The last id read. @returns The next orders. */
  private async list(before: Date, cursor: string): Promise<ExpiredOrder[]> {
    const { data } = await this.query().graph({
      entity: "order",
      fields: [
        "id",
        "customer_id",
        "items.id",
        "cart.id",
        "payment_collections.id",
        "fulfillments.id",
        "returns.id",
      ],
      filters: { id: { $gt: cursor }, updated_at: { $lt: before } } as never,
      pagination: { take: PAGE, order: { id: "ASC" } },
    });
    return data as unknown as ExpiredOrder[];
  }

  /**
   * Delete an order. The order itself goes last, so a failure is tried again the next night.
   *
   * @param order The order.
   */
  private async delete(order: ExpiredOrder): Promise<void> {
    const { container, supply, customerOrders, reviews, reviewDesk, affiliates } = this.deps;
    const { invoiceStore, disputeStore } = this.deps;
    const owned = { order_id: order.id };
    // Without its order, a review could not be found again when its author asks to be erased.
    const written = await reviews.listReviews({ order_line_item_id: idsOf(order.items) });
    await reviewDesk.remove(idsOf(written));
    await reviews.deleteReviewInvites(owned as never);
    await customerOrders.deleteWithdrawalStatements(owned as never);
    await supply.deleteSupplierOrders(owned as never);
    await supply.deleteUnroutedOrders([order.id]);
    await affiliates.deleteOrderAttributions(owned as never);
    await invoiceStore.deleteInvoices(owned as never);
    await disputeStore.deletePaymentDisputes(owned as never);

    const fulfillment = container.resolve(Modules.FULFILLMENT);
    for (const id of idsOf(order.fulfillments)) {
      // Medusa deletes only cancelled fulfillments; nothing is sent to the supplier here.
      await fulfillment.updateFulfillment(id, { canceled_at: new Date() } as never);
      await fulfillment.deleteFulfillment(id);
    }
    const collections = idsOf(order.payment_collections);
    if (collections.length > 0) {
      await container.resolve(Modules.PAYMENT).deletePaymentCollections(collections);
    }
    if (order.cart) await container.resolve(Modules.CART).deleteCarts([order.cart.id]);
    const orders = container.resolve(Modules.ORDER);
    const returns = idsOf(order.returns);
    if (returns.length > 0) await orders.deleteReturns(returns);
    await container
      .resolve(ContainerRegistrationKeys.LINK)
      .delete({ [Modules.ORDER]: { order_id: order.id } });
    await orders.deleteOrders([order.id]);
    if (order.customer_id) await this.forgetGuest(order.customer_id);
  }

  /** @param customerId Who bought. Deletes a guest with no other order who accepted no offers. */
  private async forgetGuest(customerId: string): Promise<void> {
    const { container } = this.deps;
    const customers = container.resolve(Modules.CUSTOMER);
    const [customer] = await customers.listCustomers({ id: customerId, has_account: false });
    if (!customer || customer.metadata?.marketing_opt_in) return;
    const others = await container
      .resolve(Modules.ORDER)
      .listOrders({ customer_id: customerId }, { select: ["id"], take: 1 });
    if (others.length === 0) await customers.deleteCustomers([customerId]);
  }

  /** @returns Medusa's query engine. */
  private query() {
    return this.deps.container.resolve(ContainerRegistrationKeys.QUERY);
  }
}

/** @param rows Records, some of which may be missing. @returns Their ids. */
function idsOf(rows: readonly ({ id: string } | null)[] | null | undefined): string[] {
  return (rows ?? []).flatMap((row) => (row ? [row.id] : []));
}
