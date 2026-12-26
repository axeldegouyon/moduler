import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Text } from "@medusajs/ui";
import { api, useAction } from "../../../lib/api";
import { MediaGrid, type MediaItem } from "../../../lib/media";
import { useText } from "../../../lib/text";
import { ConfirmButton, FormDrawer, Panel } from "../../../lib/ui";

/** What is known of a picture, and what can be done with it. */
function MediaDetails(props: { item: MediaItem; locales: string[]; reload: () => void }) {
  const { item, locales, reload } = props;
  const { t } = useText();
  const { run } = useAction(reload);
  const pages = item.uses.map(({ title }) => title).join(", ");
  return (
    <>
      <Text size="small" weight="plus" className="truncate" title={item.name}>
        {item.name}
      </Text>
      <Text size="xsmall" className="text-ui-fg-subtle">
        {item.width} × {item.height}
        <br />
        {pages ? t("media.usedBy", { pages }) : t("media.unused")}
        {Object.keys(item.alt).length === 0 && (
          <>
            <br />
            {t("media.notDescribed")}
          </>
        )}
      </Text>
      <div className="flex flex-wrap gap-2">
        <FormDrawer
          button={t("media.describe")}
          title={item.name}
          description={t("media.describeText")}
          fields={locales.map((locale) => ({
            name: locale,
            label: t("media.alt", { locale }),
            value: item.alt[locale],
            required: false,
          }))}
          onSubmit={(alt) =>
            run(
              () => api(`media/${item.id}`, { method: "POST", body: { alt } }),
              t("media.described"),
            )
          }
        />
        <ConfirmButton
          button={t("common.delete")}
          title={t("media.delete")}
          description={t("media.deleteText")}
          disabled={item.uses.length > 0}
          onConfirm={() =>
            run(() => api(`media/${item.id}`, { method: "DELETE" }), t("media.deleted"))
          }
        />
      </div>
    </>
  );
}

/** Every picture of the library. */
export default function MediaPage() {
  const { t } = useText();
  return (
    <Panel title={t("menu.media")}>
      <MediaGrid>
        {(item, { locales }, reload) => (
          <MediaDetails item={item} locales={locales} reload={reload} />
        )}
      </MediaGrid>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.media", translationNs: "moduler" });
