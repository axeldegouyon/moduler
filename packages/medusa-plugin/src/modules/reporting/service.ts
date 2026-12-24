import type { Context } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import { type AD_CHANNELS, AdSpendDay, PnlDayNote } from "./models";

export interface AdSpendInput {
  day: string;
  channel: (typeof AD_CHANNELS)[number];
  amount: number;
  currency_code: string;
}

/** Advertising spend and daily notes; the P&L itself is computed on request. */
export default class ReportingModuleService extends MedusaService({ AdSpendDay, PnlDayNote }) {
  /**
   * Store advertising spend. A day and channel already stored are replaced.
   *
   * @param rows The spend, one row per day and channel.
   * @param source Where the rows come from.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async importAdSpend(
    rows: AdSpendInput[],
    source: "manual" | "csv" | "api",
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    if (rows.length === 0) return;
    const latest = new Map(rows.map((row) => [`${row.day}|${row.channel}`, row]));
    const stored = await this.listAdSpendDays(
      { day: [...new Set(rows.map((row) => row.day))] },
      {},
      sharedContext,
    );
    const replaced = stored.filter((row) => latest.has(`${row.day}|${row.channel}`));
    if (replaced.length > 0) {
      await this.deleteAdSpendDays(
        replaced.map((row) => row.id),
        sharedContext,
      );
    }
    await this.createAdSpendDays(
      [...latest.values()].map((row) => ({ ...row, source })),
      sharedContext,
    );
  }

  /**
   * Explain a day's result.
   *
   * @param day The day, as an ISO date.
   * @param cause The explanation.
   * @param operatorId Who wrote it.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async saveNote(
    day: string,
    cause: string,
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<void> {
    const [existing] = await this.listPnlDayNotes({ day }, {}, sharedContext);
    const values = { cause, updated_by: operatorId };
    if (existing) {
      await this.updatePnlDayNotes({ selector: { day }, data: values }, sharedContext);
    } else {
      await this.createPnlDayNotes({ day, ...values }, sharedContext);
    }
  }
}
