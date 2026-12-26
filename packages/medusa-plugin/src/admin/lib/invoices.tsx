import { Button } from "@medusajs/ui";
import { useText } from "./text";
import { DataTable, Status } from "./ui";

export interface InvoiceRow {
  id: string;
  type: "INVOICE" | "CREDIT_NOTE";
  number: string;
  issued_on: string;
  order_id: string;
  order_number: number;
  buyer: string;
  country_code: string;
  currency_code: string;
  total: number;
  reason: string;
}

/** Invoices and credit notes, with a link to each PDF. */
export function InvoiceTable(props: { invoices: InvoiceRow[]; withOrder?: boolean }) {
  const { t, words, money } = useText();
  return (
    <DataTable
      rows={props.invoices}
      empty={t("invoices.none")}
      columns={[
        { label: t("common.date"), cell: (row) => row.issued_on },
        { label: t("invoices.number"), cell: (row) => row.number },
        { label: t("invoices.type"), cell: (row) => <Status code={row.type} /> },
        ...(props.withOrder
          ? [
              {
                label: t("common.order"),
                cell: (row: InvoiceRow) => (
                  <a href={`/app/orders/${row.order_id}`} className="underline">
                    #{row.order_number}
                  </a>
                ),
              },
              { label: t("invoices.buyer"), cell: (row: InvoiceRow) => row.buyer },
              {
                label: t("invoices.country"),
                cell: (row: InvoiceRow) => row.country_code.toUpperCase(),
              },
            ]
          : [{ label: t("invoices.reason"), cell: (row: InvoiceRow) => words(row.reason) }]),
        {
          label: t("invoices.total"),
          cell: (row) => money(row.type === "INVOICE" ? row.total : -row.total, row.currency_code),
        },
        {
          label: t("common.actions"),
          cell: (row) => (
            <Button size="small" variant="secondary" asChild>
              <a
                href={`/admin/moduler/invoices/${row.id}`}
                download
                aria-label={t("invoices.downloadOne", { number: row.number })}
              >
                {t("invoices.download")}
              </a>
            </Button>
          ),
        },
      ]}
    />
  );
}
