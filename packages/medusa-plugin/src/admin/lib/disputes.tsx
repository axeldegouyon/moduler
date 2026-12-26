import { Button } from "@medusajs/ui";
import { api, useAction } from "./api";
import { useText } from "./text";
import { ConfirmButton, DataTable, Status } from "./ui";

export interface DisputeRow {
  id: string;
  provider: "STRIPE" | "PAYPAL";
  reference: string;
  order_id: string | null;
  order_number: number | null;
  amount: number;
  currency_code: string;
  reason: string;
  status: "OPEN" | "UNDER_REVIEW" | "WON" | "LOST";
  due_by: string | null;
  opened_at: string;
  url: string | null;
}

/** Disputes, with a link to where each one is answered. */
export function DisputeTable(props: { disputes: DisputeRow[]; onDone: () => void }) {
  const { t, words, money, dateTime } = useText();
  const { isRunning, run } = useAction(props.onDone);
  const close = (row: DisputeRow, status: "WON" | "LOST") =>
    run(
      () => api(`disputes/${row.id}`, { method: "POST", body: { status } }),
      t("disputes.recorded"),
    );
  return (
    <DataTable
      rows={props.disputes}
      empty={t("disputes.none")}
      columns={[
        { label: t("disputes.openedAt"), cell: (row) => dateTime(row.opened_at) },
        {
          label: t("common.order"),
          cell: (row) =>
            row.order_id ? (
              <a href={`/app/orders/${row.order_id}`} className="underline">
                #{row.order_number}
              </a>
            ) : (
              "–"
            ),
        },
        { label: t("common.amount"), cell: (row) => money(row.amount, row.currency_code) },
        { label: t("common.reason"), cell: (row) => words(row.reason) },
        { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
        {
          label: t("disputes.dueBy"),
          cell: (row) => (row.status === "OPEN" ? dateTime(row.due_by) : "–"),
        },
        {
          label: t("common.actions"),
          cell: (row) => (
            <div className="flex flex-wrap gap-2">
              {row.url && (
                <Button size="small" variant="secondary" asChild>
                  <a href={row.url} target="_blank" rel="noreferrer">
                    {t("disputes.answer", {
                      provider: row.provider === "STRIPE" ? "Stripe" : "PayPal",
                    })}
                  </a>
                </Button>
              )}
              {(row.status === "OPEN" || row.status === "UNDER_REVIEW") &&
                (["WON", "LOST"] as const).map((status) => (
                  <ConfirmButton
                    key={status}
                    button={t(`disputes.${status}`)}
                    title={t(`disputes.${status}Title`)}
                    description={t(`disputes.${status}Text`)}
                    disabled={isRunning}
                    onConfirm={() => close(row, status)}
                  />
                ))}
            </div>
          ),
        },
      ]}
    />
  );
}
