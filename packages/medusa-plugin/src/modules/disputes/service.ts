import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { lockKey } from "../../lib/sql";
import { PaymentDispute } from "./models";

export type DisputeRecord = InferTypeOf<typeof PaymentDispute>;
export type DisputeStatus = DisputeRecord["status"];

/** What a provider says about a dispute, in the same words for every provider. */
export interface DisputeReport {
  provider: DisputeRecord["provider"];
  ref: string;
  amount: number;
  currencyCode: string;
  reason: string;
  status: DisputeStatus;
  dueBy: Date | null;
  openedAt: Date;
  reportedAt: Date;
}

/** @param status A status. @returns Whether the dispute has a result. */
export function isClosed(status: DisputeStatus): status is "WON" | "LOST" {
  return status === "WON" || status === "LOST";
}

/** The disputes on the payments of the store. */
export default class DisputesModuleService extends MedusaService({ PaymentDispute }) {
  /**
   * Store what a provider reports. Its messages may come twice, or in the wrong order.
   *
   * @param report The report.
   * @param payment The payment and the order it is about, when the store knows them.
   * @param sharedContext Medusa's transaction context.
   * @returns The dispute, and its status before; null for a new one.
   */
  @InjectTransactionManager()
  async report(
    report: DisputeReport,
    payment: { paymentId: string | null; orderId: string | null },
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ dispute: DisputeRecord; before: DisputeStatus | null }> {
    const { provider, ref, status } = report;
    await lockKey(sharedContext, `dispute:${provider}:${ref}`);
    const [known] = await this.listPaymentDisputes(
      { provider, provider_ref: ref },
      {},
      sharedContext,
    );
    if (known && new Date(known.reported_at) > report.reportedAt) {
      return { dispute: known, before: known.status };
    }
    const values = {
      amount: report.amount,
      currency_code: report.currencyCode,
      reason: report.reason,
      status,
      due_by: report.dueBy ?? known?.due_by ?? null,
      reported_at: report.reportedAt,
      closed_at: isClosed(status) ? (known?.closed_at ?? report.reportedAt) : null,
      ...(payment.paymentId && { payment_id: payment.paymentId }),
      ...(payment.orderId && { order_id: payment.orderId }),
    };
    if (known) {
      const dispute = await this.updatePaymentDisputes({ id: known.id, ...values }, sharedContext);
      return { dispute: dispute as DisputeRecord, before: known.status };
    }
    const dispute = await this.createPaymentDisputes(
      { ...values, provider, provider_ref: ref, opened_at: report.openedAt },
      sharedContext,
    );
    return { dispute: dispute as DisputeRecord, before: null };
  }

  /**
   * Record the result of a dispute that its provider did not report.
   *
   * @param id The dispute.
   * @param status Its result.
   * @param operatorId Who records it.
   * @param sharedContext Medusa's transaction context.
   * @returns The dispute.
   * @throws {MedusaError} If it already has a result.
   */
  @InjectTransactionManager()
  async close(
    id: string,
    status: "WON" | "LOST",
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<DisputeRecord> {
    const { provider, provider_ref } = await this.retrievePaymentDispute(id, {}, sharedContext);
    await lockKey(sharedContext, `dispute:${provider}:${provider_ref}`);
    const dispute = await this.retrievePaymentDispute(id, {}, sharedContext);
    if (isClosed(dispute.status)) {
      throw new MedusaError(MedusaError.Types.NOT_ALLOWED, "This dispute already has a result");
    }
    return (await this.updatePaymentDisputes(
      { id, status, closed_at: new Date(), closed_by: operatorId },
      sharedContext,
    )) as DisputeRecord;
  }
}
