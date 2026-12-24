import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Checkbox, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { dateTime, isoDay, money } from "../../../lib/format";
import { Choice, DataTable, type Field, FormDrawer, Panel, Ready, Status } from "../../../lib/ui";

interface AffiliateRow {
  id: string;
  handle: string;
  display_name: string;
  contact_email: string;
  commission_rate: number;
  status: string;
  payout_provider: string | null;
  payout_ready_at: string | null;
  codes: string[];
  owed: { currency_code: string; amount: number }[];
}

interface CommissionRow {
  id: string;
  affiliate: string;
  order_id: string;
  kind: string;
  base_amount: number;
  rate: number;
  amount: number;
  currency_code: string;
  status: string;
  created_at: string;
  reference: string | null;
}

interface PayoutRow {
  id: string;
  affiliate: { display_name: string };
  provider: string;
  amount: number;
  currency_code: string;
  status: string;
  failure_reason: string | null;
  provider_ref: string | null;
  created_at: string;
}

/** @param row The affiliate to change, or nothing for a new one. @returns The fields of the form. */
function fields(row?: AffiliateRow): Field[] {
  return [
    { name: "display_name", label: "Name", value: row?.display_name },
    {
      name: "handle",
      label: "Handle",
      value: row?.handle,
      hint: "Used in the link: lower-case letters, digits and hyphens.",
    },
    { name: "contact_email", label: "Email", type: "email", value: row?.contact_email },
    {
      name: "commission_percent",
      label: "Commission (%)",
      type: "number",
      min: 0,
      max: 100,
      step: "any",
      value: row && Math.round(row.commission_rate * 10_000) / 100,
      required: false,
      hint: "Applies to future orders. Empty: the store's default rate.",
    },
    {
      name: "status",
      label: "Status",
      type: "select",
      options: ["ACTIVE", "PAUSED", "CLOSED"],
      value: row?.status,
    },
    {
      name: "codes",
      label: "Codes",
      value: row?.codes.join(", "),
      required: false,
      hint: "Codes of existing promotions, separated by commas.",
    },
  ];
}

/** @param values The form. @returns The body the API expects. */
function toBody({ commission_percent, codes, ...values }: Record<string, string>) {
  return {
    ...values,
    ...(commission_percent && { commission_rate: Number(commission_percent) / 100 }),
    codes: (codes ?? "")
      .split(",")
      .map((code) => code.trim())
      .filter(Boolean),
  };
}

/** The affiliates, their codes and what they are owed. */
function Affiliates() {
  const affiliates = useApi<{ affiliates: AffiliateRow[] }>("affiliates");
  const { run } = useAction(affiliates.reload);
  return (
    <Panel
      title="Affiliates"
      actions={
        <FormDrawer
          primary
          button="Add an affiliate"
          title="Add an affiliate"
          fields={fields()}
          onSubmit={(values) =>
            run(
              () => api("affiliates", { method: "POST", body: toBody(values) }),
              "Affiliate added",
            )
          }
        />
      }
    >
      <Ready of={affiliates}>
        {(data) => (
          <DataTable
            rows={data.affiliates}
            empty="No affiliate yet."
            columns={[
              { label: "Name", cell: (row) => row.display_name },
              { label: "Email", cell: (row) => row.contact_email },
              { label: "Codes", cell: (row) => row.codes.join(", ") || "–" },
              {
                label: "Rate",
                cell: (row) => `${Math.round(row.commission_rate * 10_000) / 100} %`,
              },
              {
                label: "Owed",
                cell: (row) =>
                  row.owed.map((sum) => money(sum.amount, sum.currency_code)).join(", ") || "–",
              },
              {
                label: "Paid by",
                cell: (row) => (row.payout_ready_at ? row.payout_provider : "Not chosen yet"),
              },
              { label: "Status", cell: (row) => <Status code={row.status} /> },
              {
                label: "Actions",
                cell: (row) => (
                  <FormDrawer
                    button="Edit"
                    title={row.display_name}
                    fields={fields(row)}
                    onSubmit={(values) =>
                      run(
                        () => api(`affiliates/${row.id}`, { method: "POST", body: toBody(values) }),
                        "Affiliate saved",
                      )
                    }
                  />
                ),
              },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Commissions of a month, which can be exported or marked as paid by hand. */
function Commissions({ onPaid }: { onPaid: () => void }) {
  const [status, setStatus] = useState("APPROVED");
  const [month, setMonth] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const query = `commissions?status=${status}${month && `&month=${month}`}`;
  const commissions = useApi<{ commissions: CommissionRow[] }>(query);
  const { run } = useAction(() => {
    setChosen([]);
    commissions.reload();
    onPaid();
  });
  return (
    <Panel
      title="Commissions"
      actions={
        <>
          <input
            type="month"
            aria-label="Month"
            value={month}
            max={isoDay(new Date()).slice(0, 7)}
            onChange={(event) => setMonth(event.target.value)}
            className="rounded-md border bg-ui-bg-field px-2 py-1 text-sm"
          />
          <Choice
            label="Status"
            value={status}
            options={["PENDING", "APPROVED", "PAID", "VOIDED"]}
            onChange={(value) => {
              setStatus(value);
              setChosen([]);
            }}
          />
          <Button size="small" variant="secondary" asChild>
            <a href={`/admin/moduler/${query}&format=csv`} download>
              Export CSV
            </a>
          </Button>
          {chosen.length > 0 && (
            <FormDrawer
              button={`Mark ${chosen.length} as paid`}
              title="Record a payment made outside the store"
              description="The affiliate sees these commissions as paid."
              fields={[{ name: "reference", label: "Reference of the payment" }]}
              onSubmit={({ reference }) =>
                run(
                  () =>
                    api("commissions/pay", {
                      method: "POST",
                      body: { entry_ids: chosen, reference },
                    }),
                  "Commissions marked as paid",
                )
              }
            />
          )}
        </>
      }
    >
      <Ready of={commissions}>
        {(data) => (
          <DataTable
            rows={data.commissions}
            empty="No commission here."
            columns={[
              {
                label: "Choose",
                cell: (row) =>
                  row.status === "APPROVED" && (
                    <Checkbox
                      aria-label={`Choose the commission of ${row.affiliate}`}
                      checked={chosen.includes(row.id)}
                      onCheckedChange={(checked) =>
                        setChosen(
                          checked ? [...chosen, row.id] : chosen.filter((id) => id !== row.id),
                        )
                      }
                    />
                  ),
              },
              { label: "Affiliate", cell: (row) => row.affiliate },
              {
                label: "Order",
                cell: (row) => (
                  <a href={`/app/orders/${row.order_id}`} className="underline">
                    {row.kind === "refund" ? "Refund" : "Order"}
                  </a>
                ),
              },
              { label: "Base", cell: (row) => money(row.base_amount, row.currency_code) },
              { label: "Commission", cell: (row) => money(row.amount, row.currency_code) },
              { label: "Status", cell: (row) => <Status code={row.status} /> },
              { label: "Date", cell: (row) => dateTime(row.created_at) },
              { label: "Reference", cell: (row) => row.reference ?? "–" },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Payouts through PayPal and Stripe, which leave only once approved. */
function Payouts({ version }: { version: number }) {
  const payouts = useApi<{ payouts: PayoutRow[]; providers: string[] }>(`payouts?v=${version}`);
  const [chosen, setChosen] = useState<string[]>([]);
  const { isRunning, run } = useAction(() => {
    setChosen([]);
    payouts.reload();
  });
  return (
    <Panel
      title="Payouts"
      actions={
        payouts.data && payouts.data.providers.length > 0 ? (
          <>
            <Button
              size="small"
              variant="secondary"
              disabled={isRunning}
              onClick={() =>
                run(
                  () => api("payouts/run", { method: "POST" }),
                  "Payouts prepared from what is owed",
                )
              }
            >
              Prepare payouts now
            </Button>
            <Button
              size="small"
              disabled={isRunning || chosen.length === 0}
              onClick={() =>
                run(
                  () => api("payouts", { method: "POST", body: { payout_ids: chosen } }),
                  "Payouts approved and sent",
                )
              }
            >
              Approve and send
            </Button>
          </>
        ) : null
      }
    >
      <Ready of={payouts}>
        {(data) => (
          <DataTable
            rows={data.payouts}
            empty="No payout yet."
            columns={[
              {
                label: "Choose",
                cell: (row) =>
                  row.status === "PENDING" && (
                    <Checkbox
                      aria-label={`Choose the payout of ${row.affiliate.display_name}`}
                      checked={chosen.includes(row.id)}
                      onCheckedChange={(checked) =>
                        setChosen(
                          checked ? [...chosen, row.id] : chosen.filter((id) => id !== row.id),
                        )
                      }
                    />
                  ),
              },
              { label: "Affiliate", cell: (row) => row.affiliate.display_name },
              { label: "Amount", cell: (row) => money(row.amount, row.currency_code) },
              { label: "Provider", cell: (row) => row.provider },
              { label: "Status", cell: (row) => <Status code={row.status} /> },
              { label: "Date", cell: (row) => dateTime(row.created_at) },
              { label: "Details", cell: (row) => row.failure_reason ?? row.provider_ref ?? "–" },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Affiliates, what they earned and how they are paid. */
export default function AffiliatesPage() {
  const [version, setVersion] = useState(0);
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">
        A commission is approved once the return window of its order is over.
      </Text>
      <Affiliates />
      <Commissions onPaid={() => setVersion(version + 1)} />
      <Payouts version={version} />
    </div>
  );
}

export const config = defineRouteConfig({ label: "Affiliates" });
