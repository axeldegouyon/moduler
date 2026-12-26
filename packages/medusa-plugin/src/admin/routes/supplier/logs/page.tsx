import { defineRouteConfig } from "@medusajs/admin-sdk";
import { useApi } from "../../../lib/api";
import { LOG_PAGE, LogSearch, useLogSearch } from "../../../lib/log-search";
import { useText } from "../../../lib/text";
import { DataTable, Pager, Panel, Ready, Status } from "../../../lib/ui";

interface ChangeRow {
  id: string;
  actor_type: "user" | "api-key" | "system";
  actor_id: string | null;
  actor_email: string | null;
  action: string;
  resource_id: string | null;
  changes: string[];
  outcome: string;
  occurred_at: string;
}

/** What operators changed in the admin: who, when and what. */
export default function LogsPage() {
  const { t, dateTime } = useText();
  const { query, offset, setOffset, search } = useLogSearch();
  const log = useApi<{ changes: ChangeRow[]; count: number }>(`logs/audit?${query}`);
  return (
    <Panel title={t("menu.logs")}>
      <LogSearch
        label={t("logs.search")}
        outcomes={["DONE", "REFUSED", "FAILED"]}
        onSearch={search}
      />
      <Ready of={log}>
        {({ changes, count }) => (
          <>
            <DataTable
              rows={changes}
              empty={t("logs.none")}
              columns={[
                { label: t("common.date"), cell: (row) => dateTime(row.occurred_at) },
                {
                  label: t("accounts.who"),
                  cell: (row) =>
                    row.actor_email ??
                    `${row.actor_type === "api-key" ? t("logs.apiKey") : ""} ${row.actor_id ?? ""}`,
                },
                { label: t("logs.action"), cell: (row) => row.action },
                { label: t("logs.on"), cell: (row) => row.resource_id ?? "–" },
                {
                  label: t("logs.changes"),
                  cell: (row) =>
                    row.changes.map((change) => (
                      <span key={change} className="block break-words">
                        {change}
                      </span>
                    )),
                },
                { label: t("common.status"), cell: (row) => <Status code={row.outcome} /> },
              ]}
            />
            <Pager offset={offset} limit={LOG_PAGE} count={count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.logs", translationNs: "moduler" });
