import { Text } from "@medusajs/ui";
import { api, useAction, useApi } from "./api";
import { useText } from "./text";
import { type Field, FormDrawer, Panel, Ready } from "./ui";

interface Answer {
  locales: string[];
  texts: Record<string, { title: string | null; description: string | null }>;
}

const NAMES = ["title", "description"] as const;

/** What search engines show of a product or a category, in each language. */
export function SeoPanel(props: { kind: "products" | "categories"; id: string }) {
  const { t } = useText();
  const path = `seo/${props.kind}/${props.id}`;
  const seo = useApi<Answer>(path);
  const { run } = useAction(seo.reload);
  const save = (values: Record<string, string>) => {
    const texts = Object.fromEntries(
      seo.data!.locales.map((locale) => [
        locale,
        Object.fromEntries(NAMES.map((name) => [name, values[`${name}:${locale}`] ?? ""])),
      ]),
    );
    return run(() => api(path, { method: "POST", body: { texts } }), t("seo.saved"));
  };
  const fields = ({ locales, texts }: Answer): Field[] =>
    locales.flatMap((locale): Field[] => [
      {
        name: `title:${locale}`,
        label: t("seo.pageTitle", { locale }),
        value: texts[locale]?.title,
        required: false,
        hint: t("seo.titleHint"),
      },
      {
        name: `description:${locale}`,
        label: t("seo.pageDescription", { locale }),
        type: "textarea",
        value: texts[locale]?.description,
        required: false,
        hint: t("seo.descriptionHint"),
      },
    ]);
  return (
    <Panel
      title={t("seo.title")}
      actions={
        seo.data && (
          <FormDrawer
            button={t("common.edit")}
            title={t("seo.title")}
            description={t("seo.intro")}
            fields={fields(seo.data)}
            onSubmit={save}
          />
        )
      }
    >
      <Ready of={seo}>
        {({ locales, texts }) => (
          <dl className="flex flex-col gap-3 px-6 py-4">
            {locales.map((locale) => (
              <div key={locale}>
                <Text as="span" size="xsmall" className="text-ui-fg-subtle">
                  <dt>{locale}</dt>
                </Text>
                <dd>
                  <Text size="small" weight="plus">
                    {texts[locale]?.title ?? t("seo.none")}
                  </Text>
                  <Text size="small" className="text-ui-fg-subtle">
                    {texts[locale]?.description}
                  </Text>
                </dd>
              </div>
            ))}
          </dl>
        )}
      </Ready>
    </Panel>
  );
}
