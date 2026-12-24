import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { isoDay } from "../../../lib/format";
import { DataTable, FormDrawer, Panel, Ready } from "../../../lib/ui";

const CHANNELS = ["meta", "google", "tiktok", "other"] as const;
const DAY = 86_400_000;

interface VariantRow {
  variantId: string;
  sku: string | null;
  title: string;
  price: number;
  cogs: number;
  paymentFees: number;
  returnAllowance: number;
  contributionMargin: number;
  contributionMarginPercent: number;
  breakEvenRoas: number | null;
  breakEvenCpa: number;
  targetRoas: number | null;
}

interface DayRow {
  day: string;
  revenue: number;
  orders: number;
  cogs: number;
  shipping: number;
  refunds: number;
  paymentFees: number;
  adSpend: Record<string, number>;
  totalAdSpend: number;
  mer: number | null;
  contributionProfit: number;
  note: { cause: string } | null;
}

/** @param value An amount in the store's main currency. @returns It with two decimals. */
const amount = (value: number | null) => (value === null ? "–" : value.toFixed(2));

/** What each product earns, and the ad performance it needs. */
function Products() {
  const economics = useApi<{ variants: VariantRow[]; settings: { marginFloorPercent: number } }>(
    "economics",
  );
  return (
    <Panel
      title="Unit economics"
      actions={
        <Button size="small" variant="secondary" asChild>
          <a href="/admin/moduler/economics?format=csv" download>
            Export CSV
          </a>
        </Button>
      }
    >
      <Ready of={economics}>
        {({ variants, settings }) => (
          <DataTable
            rows={variants}
            rowKey={(row) => row.variantId}
            empty="Map products to the supplier to see their margins."
            columns={[
              { label: "Product", cell: (row) => row.title },
              { label: "Price, no VAT", cell: (row) => amount(row.price) },
              { label: "Product and shipping cost", cell: (row) => amount(row.cogs) },
              { label: "Payment fees", cell: (row) => amount(row.paymentFees) },
              { label: "Returns", cell: (row) => amount(row.returnAllowance) },
              {
                label: "Margin",
                cell: (row) => {
                  const isLow = row.contributionMarginPercent < settings.marginFloorPercent;
                  return (
                    <span className={isLow ? "text-ui-fg-error" : undefined}>
                      {amount(row.contributionMargin)} ({row.contributionMarginPercent} %)
                      {isLow && " below the floor"}
                    </span>
                  );
                },
              },
              { label: "Break-even ROAS", cell: (row) => amount(row.breakEvenRoas) },
              { label: "Break-even CPA", cell: (row) => amount(row.breakEvenCpa) },
              { label: "Target ROAS", cell: (row) => amount(row.targetRoas) },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** What each day earned, once advertising is paid. */
function Days() {
  const [from, setFrom] = useState(isoDay(new Date(Date.now() - 29 * DAY)));
  const [to, setTo] = useState(isoDay(new Date()));
  const query = `pnl?from=${from}&to=${to}`;
  const pnl = useApi<{ days: DayRow[] }>(query);
  const { run } = useAction(pnl.reload);
  const day = (label: string, value: string, onChange: (value: string) => void) => (
    <input
      type="date"
      aria-label={label}
      value={value}
      required
      onChange={(event) => event.target.value && onChange(event.target.value)}
      className="rounded-md border bg-ui-bg-field px-2 py-1 text-sm"
    />
  );
  return (
    <Panel
      title="Daily profit and loss"
      actions={
        <>
          {day("From", from, setFrom)}
          {day("To", to, setTo)}
          <FormDrawer
            button="Enter ad spend"
            title="Enter the ad spend of a day"
            description="A day entered again is replaced."
            fields={[
              { name: "day", label: "Day", type: "date", value: to },
              { name: "channel", label: "Channel", type: "select", options: CHANNELS },
              { name: "amount", label: "Amount", type: "number", min: 0, step: "any" },
              { name: "currency_code", label: "Currency", value: "eur" },
            ]}
            onSubmit={(row) =>
              run(() => api("ad-spend", { method: "POST", body: { rows: [row] } }), "Spend saved")
            }
          />
          <FormDrawer
            button="Import spend"
            title="Import ad spend"
            description="Columns: day,channel,amount,currency_code. Days are written YYYY-MM-DD."
            fields={[{ name: "file", label: "File", type: "file" }]}
            onSubmit={(_values, form) =>
              run(async () => {
                const file = new FormData(form).get("file") as File;
                await api("ad-spend", { method: "POST", body: { csv: await file.text() } });
              }, "Spend imported")
            }
          />
          <Button size="small" variant="secondary" asChild>
            <a href={`/admin/moduler/${query}&format=csv`} download>
              Export CSV
            </a>
          </Button>
        </>
      }
    >
      <Ready of={pnl}>
        {({ days }) => (
          <DataTable
            rows={days}
            rowKey={(row) => row.day}
            empty="No day in this period."
            columns={[
              { label: "Day", cell: (row) => row.day },
              { label: "Orders", cell: (row) => row.orders },
              { label: "Revenue, no VAT", cell: (row) => amount(row.revenue) },
              { label: "Products", cell: (row) => amount(row.cogs) },
              { label: "Shipping", cell: (row) => amount(row.shipping) },
              { label: "Refunds", cell: (row) => amount(row.refunds) },
              { label: "Fees", cell: (row) => amount(row.paymentFees) },
              { label: "Ads", cell: (row) => amount(row.totalAdSpend) },
              { label: "MER", cell: (row) => amount(row.mer) },
              {
                label: "Profit",
                cell: (row) => (
                  <span className={row.contributionProfit < 0 ? "text-ui-fg-error" : undefined}>
                    {amount(row.contributionProfit)}
                  </span>
                ),
              },
              {
                label: "Cause",
                cell: (row) => (
                  <div className="flex items-start gap-2">
                    {row.note?.cause}
                    <FormDrawer
                      button={row.note ? "Edit" : "Explain"}
                      title={`What explains ${row.day}?`}
                      fields={[
                        {
                          name: "cause",
                          label: "Cause",
                          type: "textarea",
                          value: row.note?.cause,
                        },
                      ]}
                      onSubmit={({ cause }) =>
                        run(
                          () => api("pnl/notes", { method: "POST", body: { day: row.day, cause } }),
                          "Note saved",
                        )
                      }
                    />
                  </div>
                ),
              },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Margins and daily results, in the currency of the store's main region. */
export default function EconomicsPage() {
  return (
    <div className="flex flex-col gap-3">
      <Days />
      <Products />
    </div>
  );
}

export const config = defineRouteConfig({ label: "Margins and profit" });
