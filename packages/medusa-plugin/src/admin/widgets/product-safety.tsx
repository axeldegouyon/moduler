import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { Button, Text } from "@medusajs/ui";
import { api, useAction, useApi } from "../lib/api";
import { useText } from "../lib/text";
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

/** @param t Writes the texts. @returns The fields of the form. */
const safetyFields = (t: ReturnType<typeof useText>["t"]): Field[] => [
  { name: "manufacturer_name", label: t("safety.manufacturer") },
  {
    name: "manufacturer_address",
    label: t("safety.manufacturerAddress"),
    type: "textarea",
    hint: t("safety.addressHint"),
  },
  { name: "manufacturer_country", label: t("safety.manufacturerCountry") },
  {
    name: "responsible_person_name",
    label: t("safety.responsible"),
    required: false,
    hint: t("safety.responsibleHint"),
  },
  {
    name: "responsible_person_address",
    label: t("safety.responsibleAddress"),
    type: "textarea",
    required: false,
  },
  { name: "product_identifier", label: t("safety.identifier") },
];
const WARNING = "warning:";

/** The safety information and the claims of a product. */
export default function ProductSafetyWidget({ data: product }: DetailWidgetProps<AdminProduct>) {
  const { t, dateTime } = useText();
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
    return run(() => api(`products/${product.id}`, { method: "POST", body }), t("safety.saved"));
  };
  return (
    <>
      <Panel
        title={t("safety.title")}
        actions={
          info.data && (
            <FormDrawer
              button={info.data.safety ? t("common.edit") : t("safety.fill")}
              title={t("safety.formTitle")}
              description={t("safety.formText")}
              fields={[
                ...safetyFields(t).map((field) => ({
                  ...field,
                  value: info.data?.safety?.[field.name],
                })),
                ...info.data.locales.map((locale): Field => ({
                  name: `${WARNING}${locale}`,
                  label: t("safety.warnings", { locale }),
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
                ? t("safety.checked", {
                    manufacturer: safety.manufacturer_name!,
                    date: dateTime(safety.verified_at),
                  })
                : t("safety.missing")}
            </Text>
          )}
        </Ready>
      </Panel>
      <Panel
        title={t("claims.title")}
        actions={
          info.data && (
            <FormDrawer
              button={t("claims.add")}
              title={t("claims.add")}
              description={t("claims.addText")}
              fields={[
                { name: "claim_text", label: t("claims.claim") },
                {
                  name: "locale",
                  label: t("common.language"),
                  type: "select",
                  options: info.data.locales,
                },
                {
                  name: "evidence_ref",
                  label: t("claims.evidence"),
                  required: false,
                  hint: t("claims.evidenceHint"),
                },
              ]}
              onSubmit={(body) =>
                run(
                  () => api(`products/${product.id}/claims`, { method: "POST", body }),
                  t("claims.added"),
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
              empty={t("claims.none")}
              columns={[
                { label: t("claims.claim"), cell: (row) => row.claim_text },
                { label: t("common.language"), cell: (row) => row.locale },
                {
                  label: t("claims.evidence"),
                  cell: (row) => row.evidence_ref ?? t("common.missing"),
                },
                { label: t("claims.approvedAt"), cell: (row) => dateTime(row.approved_at) },
                {
                  label: t("common.actions"),
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      {!row.approved_at && (
                        <Button
                          size="small"
                          disabled={isRunning || !row.evidence_ref}
                          onClick={() =>
                            run(
                              () => api(`claims/${row.id}/approve`, { method: "POST" }),
                              t("claims.approved"),
                            )
                          }
                        >
                          {t("claims.approve")}
                        </Button>
                      )}
                      <FormDrawer
                        button={t("common.edit")}
                        title={t("claims.edit")}
                        description={t("claims.editText")}
                        fields={[
                          { name: "claim_text", label: t("claims.claim"), value: row.claim_text },
                          {
                            name: "evidence_ref",
                            label: t("claims.evidence"),
                            value: row.evidence_ref,
                            required: false,
                          },
                        ]}
                        onSubmit={(body) =>
                          run(
                            () => api(`claims/${row.id}`, { method: "POST", body }),
                            t("claims.saved"),
                          )
                        }
                      />
                      <ConfirmButton
                        button={t("common.delete")}
                        title={t("claims.deleteTitle")}
                        description={t("claims.deleteText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`claims/${row.id}`, { method: "DELETE" }),
                            t("claims.deleted"),
                          )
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
