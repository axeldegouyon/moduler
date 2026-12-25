import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { isoDay } from "../../../lib/format";
import { useText } from "../../../lib/text";
import { DataTable, FormDrawer, Panel, Ready } from "../../../lib/ui";

const CHANNELS = ["meta", "google", "tiktok", "other"] as const;
const SPEND_COLUMNS = "day,channel,amount,currency_code";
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
  const { t } = useText();
  const economics = useApi<{ variants: VariantRow[]; settings: { marginFloorPercent: number } }>(
    "economics",
  );
  return (
    <Panel
      title={t("economics.title")}
      actions={
        <Button size="small" variant="secondary" asChild>
          <a href="/admin/moduler/economics?format=csv" download>
            {t("common.exportCsv")}
          </a>
        </Button>
      }
    >
      <Ready of={economics}>
        {({ variants, settings }) => (
          <DataTable
            rows={variants}
            rowKey={(row) => row.variantId}
            empty={t("economics.none")}
            columns={[
              { label: t("common.product"), cell: (row) => row.title },
              { label: t("economics.price"), cell: (row) => amount(row.price) },
              { label: t("economics.cost"), cell: (row) => amount(row.cogs) },
              { label: t("economics.fees"), cell: (row) => amount(row.paymentFees) },
              { label: t("economics.returns"), cell: (row) => amount(row.returnAllowance) },
              {
                label: t("economics.margin"),
                cell: (row) => {
                  const isLow = row.contributionMarginPercent < settings.marginFloorPercent;
                  return (
                    <span className={isLow ? "text-ui-fg-error" : undefined}>
                      {amount(row.contributionMargin)} ({row.contributionMarginPercent} %)
                      {isLow && ` ${t("economics.low")}`}
                    </span>
                  );
                },
              },
              { label: t("economics.breakEvenRoas"), cell: (row) => amount(row.breakEvenRoas) },
              { label: t("economics.breakEvenCpa"), cell: (row) => amount(row.breakEvenCpa) },
              { label: t("economics.targetRoas"), cell: (row) => amount(row.targetRoas) },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** What each day earned, once advertising is paid. */
function Days() {
  const { t } = useText();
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
      title={t("pnl.title")}
      actions={
        <>
          {day(t("pnl.from"), from, setFrom)}
          {day(t("pnl.to"), to, setTo)}
          <FormDrawer
            button={t("pnl.enter")}
            title={t("pnl.enterTitle")}
            description={t("pnl.enterText")}
            fields={[
              { name: "day", label: t("pnl.day"), type: "date", value: to },
              { name: "channel", label: t("pnl.channel"), type: "select", options: CHANNELS },
              { name: "amount", label: t("common.amount"), type: "number", min: 0, step: "any" },
              { name: "currency_code", label: t("common.currency"), value: "eur" },
            ]}
            onSubmit={(row) =>
              run(() => api("ad-spend", { method: "POST", body: { rows: [row] } }), t("pnl.saved"))
            }
          />
          <FormDrawer
            button={t("pnl.import")}
            title={t("pnl.import")}
            description={t("pnl.importText", { columns: SPEND_COLUMNS })}
            fields={[{ name: "file", label: t("common.file"), type: "file" }]}
            onSubmit={(_values, form) =>
              run(async () => {
                const file = new FormData(form).get("file") as File;
                await api("ad-spend", { method: "POST", body: { csv: await file.text() } });
              }, t("pnl.imported"))
            }
          />
          <Button size="small" variant="secondary" asChild>
            <a href={`/admin/moduler/${query}&format=csv`} download>
              {t("common.exportCsv")}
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
            empty={t("pnl.none")}
            columns={[
              { label: t("pnl.day"), cell: (row) => row.day },
              { label: t("pnl.orders"), cell: (row) => row.orders },
              { label: t("pnl.revenue"), cell: (row) => amount(row.revenue) },
              { label: t("pnl.products"), cell: (row) => amount(row.cogs) },
              { label: t("pnl.shipping"), cell: (row) => amount(row.shipping) },
              { label: t("pnl.refunds"), cell: (row) => amount(row.refunds) },
              { label: t("pnl.fees"), cell: (row) => amount(row.paymentFees) },
              { label: t("pnl.ads"), cell: (row) => amount(row.totalAdSpend) },
              { label: t("pnl.mer"), cell: (row) => amount(row.mer) },
              {
                label: t("pnl.profit"),
                cell: (row) => (
                  <span className={row.contributionProfit < 0 ? "text-ui-fg-error" : undefined}>
                    {amount(row.contributionProfit)}
                  </span>
                ),
              },
              {
                label: t("pnl.cause"),
                cell: (row) => (
                  <div className="flex items-start gap-2">
                    {row.note?.cause}
                    <FormDrawer
                      button={row.note ? t("common.edit") : t("pnl.explain")}
                      title={t("pnl.explainTitle", { day: row.day })}
                      fields={[
                        {
                          name: "cause",
                          label: t("pnl.cause"),
                          type: "textarea",
                          value: row.note?.cause,
                        },
                      ]}
                      onSubmit={({ cause }) =>
                        run(
                          () => api("pnl/notes", { method: "POST", body: { day: row.day, cause } }),
                          t("pnl.noteSaved"),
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

export const config = defineRouteConfig({ label: "menu.economics", translationNs: "moduler" });
