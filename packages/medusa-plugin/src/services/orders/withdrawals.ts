import { MedusaError } from "@medusajs/framework/utils";
import { stableUuid } from "../../lib/subject";
import type CustomerOrdersModuleService from "../../modules/orders/service";
import type { OperatorAlerts } from "../alerts/operator-alerts";
import type { EventPublisher } from "../events/event-publisher";
import type { OrderReader, StoreOrder } from "../store/order-reader";
import type { OrderChanges } from "./order-changes";
import type { SignedLinks } from "./order-links";
import type { OrderStatusService } from "./order-status";

interface Dependencies {
  statements: CustomerOrdersModuleService;
  orders: OrderReader;
  changes: Pick<OrderChanges, "cancelBeforeDispatch" | "requestReturn">;
  status: Pick<OrderStatusService, "isWithdrawalOpen" | "progress">;
  links: SignedLinks;
  events: Pick<EventPublisher, "publish">;
  alerts: Pick<OperatorAlerts, "raise">;
  logger: { error(message: string, context?: object): void };
}

export interface WithdrawalForm {
  order_number: number;
  open: boolean;
  items: { id: string; title: string; quantity: number }[];
}

export interface WithdrawalRequest {
  customerName: string;
  confirmationEmail: string;
  /** The items withdrawn; every item when empty. */
  items?: { id: string; quantity: number }[];
}

/** The online withdrawal function that EU law requires. */
export class Withdrawals {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /**
   * Open the form from a signed link.
   *
   * @param token The token.
   * @returns What can be withdrawn, or null when the token is invalid or expired.
   */
  async open(token: string): Promise<WithdrawalForm | null> {
    const order = await this.findOrder(token);
    if (!order) return null;
    return {
      order_number: order.number,
      open: await this.deps.status.isWithdrawalOpen(order.id),
      items: order.lines.map(({ id, title, quantity }) => ({ id, title, quantity })),
    };
  }

  /**
   * Record a confirmed statement, then cancel or return the order.
   *
   * @param token The signed token of the order.
   * @param request What the customer confirmed.
   * @returns The date and time of the statement, or null when the token is invalid.
   * @throws {MedusaError} If the period has ended or the items were already withdrawn.
   */
  async submit(token: string, request: WithdrawalRequest): Promise<{ submittedAt: Date } | null> {
    const { statements, status, events } = this.deps;
    const order = await this.findOrder(token);
    if (!order) return null;
    if (!(await status.isWithdrawalOpen(order.id))) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "The withdrawal period has ended");
    }
    const items = request.items?.length
      ? request.items
      : order.lines.map(({ id, quantity }) => ({ id, quantity }));
    const statement = await statements.submitWithdrawal(
      {
        orderId: order.id,
        customerName: request.customerName,
        confirmationEmail: request.confirmationEmail,
        items: items.map(({ id, quantity }) => ({ orderLineItemId: id, quantity })),
      },
      new Map(order.lines.map((line) => [line.id, line.quantity])),
    );
    await this.settle(order, items);
    await events.publish({
      name: "order.withdrawn",
      eventId: stableUuid(`order.withdrawn:${statement.id}`),
      subjectId: order.subjectId,
      customerId: order.customerId,
      properties: {
        order_id: order.id,
        order_number: order.number,
        withdrawal_id: statement.id,
      },
    });
    return { submittedAt: new Date(statement.submitted_at) };
  }

  /**
   * Cancel or return what was withdrawn. The statement is already valid, so a failure here
   * goes to an operator and never back to the customer.
   *
   * @param order The order.
   * @param items The items withdrawn.
   */
  private async settle(order: StoreOrder, items: { id: string; quantity: number }[]) {
    const { status, changes, alerts } = this.deps;
    const { stage } = await status.progress(order.id);
    const isShipped = stage === "SHIPPED" || stage === "DELIVERED";
    const isWhole = order.lines.every(
      (line) => items.find((item) => item.id === line.id)?.quantity === line.quantity,
    );
    let handled = true;
    try {
      if (isShipped) await changes.requestReturn(order.id, items);
      else if (isWhole) await changes.cancelBeforeDispatch(order.id);
      // A part of an order cannot be cancelled at the supplier without an operator.
      else handled = false;
    } catch (error) {
      this.deps.logger.error("A withdrawal could not be settled", error as Error);
      handled = false;
    }
    if (handled) return;
    await alerts.raise({
      title: "A withdrawal needs an operator",
      description: `Order ${order.number}: settle the withdrawal and refund it within 14 days`,
    });
  }

  /** @param token A signed token. @returns Its order, or null. */
  private async findOrder(token: string): Promise<StoreOrder | null> {
    const orderId = this.deps.links.verify("withdrawal", token);
    return orderId ? this.deps.orders.read(orderId) : null;
  }
}
