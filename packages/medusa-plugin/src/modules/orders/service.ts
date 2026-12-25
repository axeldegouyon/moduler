import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { lockKey } from "../../lib/sql";
import { WithdrawalStatement, WithdrawalStatementLine } from "./models";

export type WithdrawalRecord = InferTypeOf<typeof WithdrawalStatement>;

export interface WithdrawalInput {
  orderId: string;
  customerName: string;
  confirmationEmail: string;
  items: { orderLineItemId: string; quantity: number }[];
}

/** What customers declare about their orders: withdrawal statements. */
export default class CustomerOrdersModuleService extends MedusaService({
  WithdrawalStatement,
  WithdrawalStatementLine,
}) {
  /**
   * Store a withdrawal statement, unless its items were already withdrawn.
   *
   * @param input The statement.
   * @param ordered The quantity ordered of each order line.
   * @param sharedContext Medusa's transaction context.
   * @returns The statement.
   * @throws {MedusaError} If an item is unknown or more is withdrawn than was ordered.
   */
  @InjectTransactionManager()
  async submitWithdrawal(
    input: WithdrawalInput,
    ordered: ReadonlyMap<string, number>,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<WithdrawalRecord> {
    await lockKey(sharedContext, `withdrawal:${input.orderId}`);
    const previous = await this.listWithdrawalStatements(
      { order_id: input.orderId },
      { relations: ["lines"] },
      sharedContext,
    );
    const remaining = new Map(ordered);
    const withdraw = (lineId: string, quantity: number) =>
      remaining.set(lineId, (remaining.get(lineId) ?? 0) - quantity);
    for (const line of previous.flatMap((statement) => statement.lines)) {
      withdraw(line.order_line_item_id, line.quantity);
    }
    for (const item of input.items) withdraw(item.orderLineItemId, item.quantity);
    if (
      input.items.length === 0 ||
      input.items.some((item) => item.quantity < 1) ||
      [...remaining.values()].some((quantity) => quantity < 0)
    ) {
      throw new MedusaError(
        MedusaError.Types.NOT_ALLOWED,
        "These items cannot be withdrawn, or were already withdrawn",
      );
    }
    const statement = await this.createWithdrawalStatements(
      {
        order_id: input.orderId,
        customer_name: input.customerName,
        confirmation_email: input.confirmationEmail,
        submitted_at: new Date(),
      },
      sharedContext,
    );
    await this.createWithdrawalStatementLines(
      input.items.map((item) => ({
        withdrawal_statement_id: statement.id,
        order_line_item_id: item.orderLineItemId,
        quantity: item.quantity,
      })),
      sharedContext,
    );
    return statement as WithdrawalRecord;
  }
}
