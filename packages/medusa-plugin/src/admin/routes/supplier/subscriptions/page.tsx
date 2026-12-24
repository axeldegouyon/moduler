import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { money } from "../../../lib/format";
import { Choice, ConfirmButton, DataTable, Pager, Panel, Ready, Status } from "../../../lib/ui";

const LIMIT = 50;

interface SubscriptionRow {
  id: string;
  customer_id: string;
  title: string;
  quantity: number;
  interval_days: number;
  next_renewal_on: string | null;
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
  const [status, setStatus] = useState("ACTIVE");
  const [offset, setOffset] = useState(0);
  const subscriptions = useApi<{ subscriptions: SubscriptionRow[]; count: number }>(
    `subscriptions?status=${status}&limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(subscriptions.reload);
  return (
    <Panel
      title="Subscriptions"
      actions={
        <Choice
          label="Status"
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
              empty="No subscription here."
              columns={[
                { label: "Product", cell: (row) => `${row.quantity} × ${row.title}` },
                {
                  label: "Customer",
                  cell: (row) => (
                    <a href={`/app/customers/${row.customer_id}`} className="underline">
                      Open
                    </a>
                  ),
                },
                { label: "Every", cell: (row) => `${row.interval_days} days` },
                { label: "Amount", cell: (row) => money(row.amount, row.currency_code) },
                { label: "Next charge", cell: (row) => row.next_renewal_on ?? "–" },
                {
                  label: "Renewals",
                  cell: (row) => (
                    <ul>
                      {row.renewals.map((renewal) => (
                        <li key={renewal.id}>
                          {renewal.renewal_on} <Status code={renewal.status} />{" "}
                          {renewal.order_id ? (
                            <a href={`/app/orders/${renewal.order_id}`} className="underline">
                              Order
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
                  label: "Actions",
                  cell: (row) =>
                    row.status !== "CANCELLED" && (
                      <ConfirmButton
                        button="Cancel subscription"
                        title="Cancel this subscription?"
                        description="No further charge is made, and the customer gets an email."
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`subscriptions/${row.id}/cancel`, { method: "POST" }),
                            "Subscription cancelled",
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

export const config = defineRouteConfig({ label: "Subscriptions" });
