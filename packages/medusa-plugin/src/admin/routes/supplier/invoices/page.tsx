import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Input, Label } from "@medusajs/ui";
import { useState } from "react";
import { useApi } from "../../../lib/api";
import { isoDay } from "../../../lib/format";
import { type InvoiceRow, InvoiceTable } from "../../../lib/invoices";
import { LOG_PAGE, LogSearch, useLogSearch } from "../../../lib/log-search";
import { useText } from "../../../lib/text";
import { DataTable, Pager, Panel, Ready } from "../../../lib/ui";

interface VatRow {
  country_code: string;
  rate: number;
  currency_code: string;
  net: number;
  vat: number;
}

/** @returns The first and the last day of the month before, which is the next one to declare. */
function lastMonth(): { from: string; to: string } {
  const now = new Date();
  const day = (month: number, date: number) =>
    isoDay(new Date(Date.UTC(now.getFullYear(), month, date)));
  return { from: day(now.getMonth() - 1, 1), to: day(now.getMonth(), 0) };
}

/** The VAT to declare in each country, for a period. */
function Vat() {
  const { t, money } = useText();
  const [period, setPeriod] = useState(lastMonth);
  const query = `vat?from=${period.from}&to=${period.to}`;
  const totals = useApi<{ totals: VatRow[] }>(query);
  return (
    <Panel
      title={t("invoices.vat")}
      actions={
        <>
          {(["from", "to"] as const).map((name) => (
            <Label key={name} size="small" className="flex items-center gap-2">
              {t(`common.${name}`)}
              <Input
                type="date"
                size="small"
                value={period[name]}
                onChange={({ target }) =>
                  target.value && setPeriod({ ...period, [name]: target.value })
                }
              />
            </Label>
          ))}
          <Button size="small" variant="secondary" asChild>
            <a href={`/admin/moduler/${query}&format=csv`} download>
              {t("common.exportCsv")}
            </a>
          </Button>
        </>
      }
    >
      <Ready of={totals}>
        {(data) => (
          <DataTable
            rows={data.totals}
            rowKey={(row) => `${row.country_code}-${row.currency_code}-${row.rate}`}
            empty={t("invoices.none")}
            columns={[
              { label: t("invoices.country"), cell: (row) => row.country_code.toUpperCase() },
              { label: t("invoices.rate"), cell: (row) => `${row.rate} %` },
              { label: t("invoices.net"), cell: (row) => money(row.net, row.currency_code) },
              { label: t("invoices.vatAmount"), cell: (row) => money(row.vat, row.currency_code) },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Every invoice and credit note, and the VAT they add up to. */
export default function InvoicesPage() {
  const { t } = useText();
  const { query, offset, setOffset, search } = useLogSearch();
  const loaded = useApi<{ invoices: InvoiceRow[]; count: number }>(`invoices?${query}`);
  return (
    <div className="flex flex-col gap-3">
      <Vat />
      <Panel title={t("menu.invoices")}>
        <LogSearch
          label={t("invoices.number")}
          choice={t("invoices.type")}
          outcomes={["INVOICE", "CREDIT_NOTE"]}
          onSearch={search}
        />
        <Ready of={loaded}>
          {({ invoices, count }) => (
            <>
              <InvoiceTable invoices={invoices} withOrder />
              <Pager offset={offset} limit={LOG_PAGE} count={count} onChange={setOffset} />
            </>
          )}
        </Ready>
      </Panel>
    </div>
  );
}

export const config = defineRouteConfig({ label: "menu.invoices", translationNs: "moduler" });
