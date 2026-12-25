import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { useText } from "../../../lib/text";
import { Choice, ConfirmButton, DataTable, Pager, Panel, Ready, Status } from "../../../lib/ui";

const LIMIT = 50;

interface SubscriptionRow {
  id: string;
  customer_id: string;
  title: string;
  quantity: number;
  interval_days: number;
  next_renewal_on: string | null;
  is_last_delivery: boolean;
  amount: number;
  currency_code: string;
  status: string;
  renewals: {
    id: string;
    renewal_on: string;
    status: string;
    order_id: string | null;
    last_error: string | null;
  }[];
}

/** Subscriptions and what happened at each renewal. */
export default function SubscriptionsPage() {
  const { t, money } = useText();
  const [status, setStatus] = useState("ACTIVE");
  const [offset, setOffset] = useState(0);
  const subscriptions = useApi<{ subscriptions: SubscriptionRow[]; count: number }>(
    `subscriptions?status=${status}&limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(subscriptions.reload);
  return (
    <Panel
      title={t("menu.subscriptions")}
      actions={
        <Choice
          label={t("common.status")}
          value={status}
          options={["ACTIVE", "PAUSED", "CANCELLED"]}
          onChange={(value) => {
            setStatus(value);
            setOffset(0);
          }}
        />
      }
    >
      <Ready of={subscriptions}>
        {(data) => (
          <>
            <DataTable
              rows={data.subscriptions}
              empty={t("subscriptions.none")}
              columns={[
                { label: t("common.product"), cell: (row) => `${row.quantity} × ${row.title}` },
                {
                  label: t("subscriptions.customer"),
                  cell: (row) => (
                    <a href={`/app/customers/${row.customer_id}`} className="underline">
                      {t("common.open")}
                    </a>
                  ),
                },
                {
                  label: t("subscriptions.every"),
                  cell: (row) => t("subscriptions.days", { days: row.interval_days }),
                },
                { label: t("common.amount"), cell: (row) => money(row.amount, row.currency_code) },
                {
                  label: t("subscriptions.next"),
                  cell: (row) => (
                    <>
                      {row.next_renewal_on ?? "–"}
                      {row.is_last_delivery && (
                        <Text size="xsmall" className="text-ui-fg-subtle">
                          {t("subscriptions.last")}
                        </Text>
                      )}
                    </>
                  ),
                },
                {
                  label: t("subscriptions.renewals"),
                  cell: (row) => (
                    <ul>
                      {row.renewals.map((renewal) => (
                        <li key={renewal.id}>
                          {renewal.renewal_on} <Status code={renewal.status} />{" "}
                          {renewal.order_id ? (
                            <a href={`/app/orders/${renewal.order_id}`} className="underline">
                              {t("common.order")}
                            </a>
                          ) : (
                            renewal.last_error
                          )}
                        </li>
                      ))}
                    </ul>
                  ),
                },
                {
                  label: t("common.actions"),
                  cell: (row) =>
                    row.status !== "CANCELLED" && (
                      <ConfirmButton
                        button={t("subscriptions.cancel")}
                        title={t("subscriptions.cancelTitle")}
                        description={t("subscriptions.cancelText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`subscriptions/${row.id}/cancel`, { method: "POST" }),
                            t("subscriptions.cancelled"),
                          )
                        }
                      />
                    ),
                },
              ]}
            />
            <Pager offset={offset} limit={LIMIT} count={data.count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.subscriptions", translationNs: "moduler" });
