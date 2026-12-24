import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Text } from "@medusajs/ui";
import { api, useAction, useApi } from "../lib/api";
import { dateTime } from "../lib/format";
import { ConfirmButton, DataTable, type Field, FormDrawer, Panel, Ready } from "../lib/ui";

interface Answer {
  safety:
    | (Record<string, string | null> & { warnings: Record<string, string>; verified_at: string })
    | null;
  claims: {
    id: string;
    locale: string;
    claim_text: string;
    evidence_ref: string | null;
    approved_at: string | null;
  }[];
  locales: string[];
}

const SAFETY_FIELDS: Field[] = [
  { name: "manufacturer_name", label: "Manufacturer" },
  {
    name: "manufacturer_address",
    label: "Manufacturer's address",
    type: "textarea",
    hint: "Postal address, and an email or web address.",
  },
  { name: "manufacturer_country", label: "Manufacturer's country (two letters)" },
  {
    name: "responsible_person_name",
    label: "Responsible person in the EU",
    required: false,
    hint: "Required when the manufacturer is outside the EU.",
  },
  {
    name: "responsible_person_address",
    label: "Responsible person's address",
    type: "textarea",
    required: false,
  },
  { name: "product_identifier", label: "Model, batch or other identifier" },
];
const WARNING = "warning:";

/** The safety information and the claims of a product. */
export default function ProductSafetyWidget({ data: product }: DetailWidgetProps<AdminProduct>) {
  const info = useApi<Answer>(`products/${product.id}`);
  const { isRunning, run } = useAction(info.reload);
  const save = (values: Record<string, string>) => {
    const entries = Object.entries(values);
    const isWarning = ([name]: [string, string]) => name.startsWith(WARNING);
    const body = {
      ...Object.fromEntries(entries.filter((entry) => !isWarning(entry))),
      warnings: Object.fromEntries(
        entries.filter(isWarning).map(([name, text]) => [name.slice(WARNING.length), text]),
      ),
    };
    return run(
      () => api(`products/${product.id}`, { method: "POST", body }),
      "Safety information saved",
    );
  };
  return (
    <>
      <Panel
        title="Product safety (GPSR)"
        actions={
          info.data && (
            <FormDrawer
              button={info.data.safety ? "Edit" : "Fill in"}
              title="Safety information"
              description="Shown on the product page. A product without it cannot be published."
              fields={[
                ...SAFETY_FIELDS.map((field) => ({
                  ...field,
                  value: info.data?.safety?.[field.name],
                })),
                ...info.data.locales.map((locale): Field => ({
                  name: `${WARNING}${locale}`,
                  label: `Warnings and safety text (${locale})`,
                  type: "textarea",
                  value: info.data?.safety?.warnings[locale],
                })),
              ]}
              onSubmit={save}
            />
          )
        }
      >
        <Ready of={info}>
          {({ safety }) => (
            <Text className="px-6 py-4">
              {safety
                ? `${safety.manufacturer_name}, checked ${dateTime(safety.verified_at)}`
                : "Missing: the product cannot be published."}
            </Text>
          )}
        </Ready>
      </Panel>
      <Panel
        title="Claims"
        actions={
          info.data && (
            <FormDrawer
              button="Add a claim"
              title="Add a claim"
              description="Customers see it once it is approved."
              fields={[
                { name: "claim_text", label: "Claim" },
                {
                  name: "locale",
                  label: "Language",
                  type: "select",
                  options: info.data.locales,
                },
                {
                  name: "evidence_ref",
                  label: "Evidence",
                  required: false,
                  hint: "Link or reference of the document that proves it.",
                },
              ]}
              onSubmit={(body) =>
                run(
                  () => api(`products/${product.id}/claims`, { method: "POST", body }),
                  "Claim added",
                )
              }
            />
          )
        }
      >
        <Ready of={info}>
          {({ claims }) => (
            <DataTable
              rows={claims}
              empty="No claim yet."
              columns={[
                { label: "Claim", cell: (row) => row.claim_text },
                { label: "Language", cell: (row) => row.locale },
                { label: "Evidence", cell: (row) => row.evidence_ref ?? "Missing" },
                { label: "Approved", cell: (row) => dateTime(row.approved_at) },
                {
                  label: "Actions",
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      {!row.approved_at && (
                        <Button
                          size="small"
                          disabled={isRunning || !row.evidence_ref}
                          onClick={() =>
                            run(
                              () => api(`claims/${row.id}/approve`, { method: "POST" }),
                              "Claim approved",
                            )
                          }
                        >
                          Approve
                        </Button>
                      )}
                      <FormDrawer
                        button="Edit"
                        title="Edit the claim"
                        description="It must be approved again."
                        fields={[
                          { name: "claim_text", label: "Claim", value: row.claim_text },
                          {
                            name: "evidence_ref",
                            label: "Evidence",
                            value: row.evidence_ref,
                            required: false,
                          },
                        ]}
                        onSubmit={(body) =>
                          run(
                            () => api(`claims/${row.id}`, { method: "POST", body }),
                            "Claim saved",
                          )
                        }
                      />
                      <ConfirmButton
                        button="Delete"
                        title="Delete this claim?"
                        description="It disappears from the product page."
                        disabled={isRunning}
                        onConfirm={() =>
                          run(() => api(`claims/${row.id}`, { method: "DELETE" }), "Claim deleted")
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
    </>
  );
}

export const config = defineWidgetConfig({ zone: "product.details.after" });
