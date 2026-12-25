import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Checkbox, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { isoDay } from "../../../lib/format";
import { useText } from "../../../lib/text";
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

/**
 * @param t Writes the texts.
 * @param row The affiliate to change, or nothing for a new one.
 * @returns The fields of the form.
 */
function fields(t: ReturnType<typeof useText>["t"], row?: AffiliateRow): Field[] {
  return [
    { name: "display_name", label: t("common.name"), value: row?.display_name },
    {
      name: "handle",
      label: t("affiliates.handle"),
      value: row?.handle,
      hint: t("affiliates.handleHint"),
    },
    { name: "contact_email", label: t("common.email"), type: "email", value: row?.contact_email },
    {
      name: "commission_percent",
      label: t("affiliates.percent"),
      type: "number",
      min: 0,
      max: 100,
      step: "any",
      value: row && Math.round(row.commission_rate * 10_000) / 100,
      required: false,
      hint: t("affiliates.percentHint"),
    },
    {
      name: "status",
      label: t("common.status"),
      type: "select",
      options: ["ACTIVE", "PAUSED", "CLOSED"],
      value: row?.status,
    },
    {
      name: "codes",
      label: t("affiliates.codes"),
      value: row?.codes.join(", "),
      required: false,
      hint: t("affiliates.codesHint"),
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
  const { t, money } = useText();
  const affiliates = useApi<{ affiliates: AffiliateRow[] }>("affiliates");
  const { run } = useAction(affiliates.reload);
  return (
    <Panel
      title={t("menu.affiliates")}
      actions={
        <FormDrawer
          primary
          button={t("affiliates.add")}
          title={t("affiliates.add")}
          fields={fields(t)}
          onSubmit={(values) =>
            run(
              () => api("affiliates", { method: "POST", body: toBody(values) }),
              t("affiliates.added"),
            )
          }
        />
      }
    >
      <Ready of={affiliates}>
        {(data) => (
          <DataTable
            rows={data.affiliates}
            empty={t("affiliates.none")}
            columns={[
              { label: t("common.name"), cell: (row) => row.display_name },
              { label: t("common.email"), cell: (row) => row.contact_email },
              { label: t("affiliates.codes"), cell: (row) => row.codes.join(", ") || "–" },
              {
                label: t("affiliates.rate"),
                cell: (row) => `${Math.round(row.commission_rate * 10_000) / 100} %`,
              },
              {
                label: t("affiliates.owed"),
                cell: (row) =>
                  row.owed.map((sum) => money(sum.amount, sum.currency_code)).join(", ") || "–",
              },
              {
                label: t("affiliates.paidBy"),
                cell: (row) =>
                  row.payout_ready_at ? row.payout_provider : t("affiliates.notChosen"),
              },
              { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
              {
                label: t("common.actions"),
                cell: (row) => (
                  <FormDrawer
                    button={t("common.edit")}
                    title={row.display_name}
                    fields={fields(t, row)}
                    onSubmit={(values) =>
                      run(
                        () => api(`affiliates/${row.id}`, { method: "POST", body: toBody(values) }),
                        t("affiliates.saved"),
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
  const { t, dateTime, money } = useText();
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
      title={t("commissions.title")}
      actions={
        <>
          <input
            type="month"
            aria-label={t("commissions.month")}
            value={month}
            max={isoDay(new Date()).slice(0, 7)}
            onChange={(event) => setMonth(event.target.value)}
            className="rounded-md border bg-ui-bg-field px-2 py-1 text-sm"
          />
          <Choice
            label={t("common.status")}
            value={status}
            options={["PENDING", "APPROVED", "PAID", "VOIDED"]}
            onChange={(value) => {
              setStatus(value);
              setChosen([]);
            }}
          />
          <Button size="small" variant="secondary" asChild>
            <a href={`/admin/moduler/${query}&format=csv`} download>
              {t("common.exportCsv")}
            </a>
          </Button>
          {chosen.length > 0 && (
            <FormDrawer
              button={t("commissions.mark", { count: chosen.length })}
              title={t("commissions.markTitle")}
              description={t("commissions.markText")}
              fields={[{ name: "reference", label: t("commissions.paymentRef") }]}
              onSubmit={({ reference }) =>
                run(
                  () =>
                    api("commissions/pay", {
                      method: "POST",
                      body: { entry_ids: chosen, reference },
                    }),
                  t("commissions.marked"),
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
            empty={t("commissions.none")}
            columns={[
              {
                label: t("common.choose"),
                cell: (row) =>
                  row.status === "APPROVED" && (
                    <Checkbox
                      aria-label={t("commissions.choose", { name: row.affiliate })}
                      checked={chosen.includes(row.id)}
                      onCheckedChange={(checked) =>
                        setChosen(
                          checked ? [...chosen, row.id] : chosen.filter((id) => id !== row.id),
                        )
                      }
                    />
                  ),
              },
              { label: t("affiliates.affiliate"), cell: (row) => row.affiliate },
              {
                label: t("common.order"),
                cell: (row) => (
                  <a href={`/app/orders/${row.order_id}`} className="underline">
                    {row.kind === "refund" ? t("commissions.refund") : t("common.order")}
                  </a>
                ),
              },
              {
                label: t("commissions.base"),
                cell: (row) => money(row.base_amount, row.currency_code),
              },
              {
                label: t("commissions.commission"),
                cell: (row) => money(row.amount, row.currency_code),
              },
              { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
              { label: t("common.date"), cell: (row) => dateTime(row.created_at) },
              { label: t("common.reference"), cell: (row) => row.reference ?? "–" },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Payouts through PayPal and Stripe, which leave only once approved. */
function Payouts({ version }: { version: number }) {
  const { t, dateTime, money } = useText();
  const payouts = useApi<{ payouts: PayoutRow[]; providers: string[] }>(`payouts?v=${version}`);
  const [chosen, setChosen] = useState<string[]>([]);
  const { isRunning, run } = useAction(() => {
    setChosen([]);
    payouts.reload();
  });
  return (
    <Panel
      title={t("payouts.title")}
      actions={
        payouts.data && payouts.data.providers.length > 0 ? (
          <>
            <Button
              size="small"
              variant="secondary"
              disabled={isRunning}
              onClick={() =>
                run(() => api("payouts/run", { method: "POST" }), t("payouts.prepared"))
              }
            >
              {t("payouts.prepare")}
            </Button>
            <Button
              size="small"
              disabled={isRunning || chosen.length === 0}
              onClick={() =>
                run(
                  () => api("payouts", { method: "POST", body: { payout_ids: chosen } }),
                  t("payouts.approved"),
                )
              }
            >
              {t("payouts.approve")}
            </Button>
          </>
        ) : null
      }
    >
      <Ready of={payouts}>
        {(data) => (
          <DataTable
            rows={data.payouts}
            empty={t("payouts.none")}
            columns={[
              {
                label: t("common.choose"),
                cell: (row) =>
                  row.status === "PENDING" && (
                    <Checkbox
                      aria-label={t("payouts.choose", { name: row.affiliate.display_name })}
                      checked={chosen.includes(row.id)}
                      onCheckedChange={(checked) =>
                        setChosen(
                          checked ? [...chosen, row.id] : chosen.filter((id) => id !== row.id),
                        )
                      }
                    />
                  ),
              },
              { label: t("affiliates.affiliate"), cell: (row) => row.affiliate.display_name },
              { label: t("common.amount"), cell: (row) => money(row.amount, row.currency_code) },
              { label: t("payouts.provider"), cell: (row) => row.provider },
              { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
              { label: t("common.date"), cell: (row) => dateTime(row.created_at) },
              {
                label: t("payouts.details"),
                cell: (row) => row.failure_reason ?? row.provider_ref ?? "–",
              },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

/** Affiliates, what they earned and how they are paid. */
export default function AffiliatesPage() {
  const { t } = useText();
  const [version, setVersion] = useState(0);
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">{t("affiliates.intro")}</Text>
      <Affiliates />
      <Commissions onPaid={() => setVersion(version + 1)} />
      <Payouts version={version} />
    </div>
  );
}

export const config = defineRouteConfig({ label: "menu.affiliates", translationNs: "moduler" });
