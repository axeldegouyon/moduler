import { defineRouteConfig } from "@medusajs/admin-sdk";
import { api, useAction, useApi } from "../../../lib/api";
import { dateTime } from "../../../lib/format";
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
  const coupons = useApi<{ coupons: CouponRow[] }>("coupons");
  const { run } = useAction(coupons.reload);
  return (
    <Panel
      title="Single-use codes"
      actions={
        <FormDrawer
          primary
          button="Issue a code"
          title="Issue a single-use code"
          description="It copies the discount of a promotion and works once, for one email."
          fields={[
            { name: "template_code", label: "Code of the promotion to copy" },
            { name: "email", label: "Customer's email", type: "email" },
            { name: "reason", label: "Reason" },
            {
              name: "days",
              label: "Valid for (days)",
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
              "Code issued",
            )
          }
        />
      }
    >
      <Ready of={coupons}>
        {(data) => (
          <DataTable
            rows={data.coupons.map((coupon) => ({ ...coupon, id: coupon.promotion_id }))}
            empty="No code issued yet."
            columns={[
              { label: "Code", cell: (row) => row.code ?? "Deleted" },
              { label: "For", cell: (row) => row.recipient_email },
              { label: "Reason", cell: (row) => row.reason },
              { label: "Expires", cell: (row) => dateTime(row.expires_at) },
              { label: "Used", cell: (row) => dateTime(row.redeemed_at) },
            ]}
          />
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "Single-use codes" });
