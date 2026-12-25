import { defineRouteConfig } from "@medusajs/admin-sdk";
import { api, useAction, useApi } from "../../../lib/api";
import { useText } from "../../../lib/text";
import { DataTable, FormDrawer, Panel, Ready } from "../../../lib/ui";

interface CouponRow {
  promotion_id: string;
  code: string | null;
  recipient_email: string;
  reason: string;
  expires_at: string;
  redeemed_at: string | null;
}

/** Single-use codes, issued by the reminders or by hand. */
export default function CouponsPage() {
  const { t, dateTime } = useText();
  const coupons = useApi<{ coupons: CouponRow[] }>("coupons");
  const { run } = useAction(coupons.reload);
  return (
    <Panel
      title={t("menu.coupons")}
      actions={
        <FormDrawer
          primary
          button={t("coupons.issue")}
          title={t("coupons.issueTitle")}
          description={t("coupons.issueText")}
          fields={[
            { name: "template_code", label: t("coupons.template") },
            { name: "email", label: t("coupons.email"), type: "email" },
            { name: "reason", label: t("common.reason") },
            {
              name: "days",
              label: t("coupons.days"),
              type: "number",
              min: 1,
              max: 365,
              value: 30,
            },
          ]}
          onSubmit={(values) =>
            run(
              () =>
                api("coupons", { method: "POST", body: { ...values, days: Number(values.days) } }),
              t("coupons.issued"),
            )
          }
        />
      }
    >
      <Ready of={coupons}>
        {(data) => (
          <DataTable
            rows={data.coupons.map((coupon) => ({ ...coupon, id: coupon.promotion_id }))}
            empty={t("coupons.none")}
            columns={[
              { label: t("coupons.code"), cell: (row) => row.code ?? t("coupons.deleted") },
              { label: t("coupons.for"), cell: (row) => row.recipient_email },
              { label: t("common.reason"), cell: (row) => row.reason },
              { label: t("coupons.expires"), cell: (row) => dateTime(row.expires_at) },
              { label: t("coupons.used"), cell: (row) => dateTime(row.redeemed_at) },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.coupons", translationNs: "moduler" });
