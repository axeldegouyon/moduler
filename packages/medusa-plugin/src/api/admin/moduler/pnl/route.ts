import type { MedusaRequest, MedusaResponse } from "@medusajs/framework/http";
import { AD_CHANNELS } from "../../../../modules/reporting/models";
import { z } from "zod";
import { parseInput, sendCsv } from "../../../../lib/http";
import { getRuntime } from "../../../../runtime";

const MAX_DAYS = 366;
const schema = z
  .object({
    from: z.iso.date(),
    to: z.iso.date(),
    format: z.enum(["json", "csv"]).default("json"),
  })
  .refine(({ from, to }) => {
    const days = (Date.parse(to) - Date.parse(from)) / 86_400_000;
    return days >= 0 && days < MAX_DAYS;
  });

/** Give the profit and loss of each day, as JSON or CSV. */
export async function GET(req: MedusaRequest, res: MedusaResponse): Promise<void> {
  const { from, to, format } = parseInput(schema, req.query);
  const days = await (await getRuntime(req.scope)).economics.listDays(from, to);
  if (format === "json") {
    res.json({ days });
    return;
  }
  sendCsv(
    res,
    `daily-pnl-${from}-${to}.csv`,
    days.map(({ adSpend, note, ...day }) => ({
      ...day,
      ...Object.fromEntries(
        AD_CHANNELS.map((channel) => [`ad_spend_${channel}`, adSpend[channel] ?? 0]),
      ),
      cause: note?.cause,
    })),
  );
}
