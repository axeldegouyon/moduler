import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Switch } from "@medusajs/ui";
import { useId, useState } from "react";
import { useApi } from "../../../lib/api";
import { type DisputeRow, DisputeTable } from "../../../lib/disputes";
import { useText } from "../../../lib/text";
import { Pager, Panel, Ready } from "../../../lib/ui";

const LIMIT = 50;

/** The payments that customers contest, first those to answer. */
export default function DisputesPage() {
  const { t } = useText();
  const id = useId();
  const [isOpen, setOpen] = useState(true);
  const [offset, setOffset] = useState(0);
  const loaded = useApi<{ disputes: DisputeRow[]; count: number }>(
    `disputes?open=${isOpen}&limit=${LIMIT}&offset=${offset}`,
  );
  return (
    <Panel
      title={t("menu.disputes")}
      actions={
        <>
          <label htmlFor={id}>{t("disputes.onlyOpen")}</label>
          <Switch
            id={id}
            checked={isOpen}
            onCheckedChange={(checked) => {
              setOpen(checked);
              setOffset(0);
            }}
          />
        </>
      }
    >
      <Ready of={loaded}>
        {({ disputes, count }) => (
          <>
            <DisputeTable disputes={disputes} onDone={loaded.reload} />
            <Pager offset={offset} limit={LIMIT} count={count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.disputes", translationNs: "moduler" });
