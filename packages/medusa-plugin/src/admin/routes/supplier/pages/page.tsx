import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button } from "@medusajs/ui";
import { Link } from "react-router-dom";
import { useApi } from "../../../lib/api";
import { LOG_PAGE, LogSearch, useLogSearch } from "../../../lib/log-search";
import { useText } from "../../../lib/text";
import { DataTable, Pager, Panel, Ready, Status } from "../../../lib/ui";

interface PageRow {
  id: string;
  type: string;
  status: string;
  role: string | null;
  updated_at: string;
  title: string;
  locales: string[];
}

/** The pages and the articles written in the admin. */
export default function PagesPage() {
  const { t, words, dateTime } = useText();
  const { query, offset, setOffset, search } = useLogSearch();
  const loaded = useApi<{ pages: PageRow[]; count: number }>(`pages?${query}`);
  return (
    <Panel
      title={t("menu.pages")}
      actions={
        <Button size="small" asChild>
          <Link to="/supplier/pages/new">{t("pages.create")}</Link>
        </Button>
      }
    >
      <LogSearch
        label={t("pages.title")}
        choice={t("pages.type")}
        outcomes={["BLOG", "LEGAL", "PAGE"]}
        hasDays={false}
        onSearch={search}
      />
      <Ready of={loaded}>
        {({ pages, count }) => (
          <>
            <DataTable
              rows={pages}
              empty={t("pages.none")}
              columns={[
                {
                  label: t("pages.title"),
                  cell: (row) => (
                    <Link to={`/supplier/pages/${row.id}`} className="underline">
                      {row.title}
                    </Link>
                  ),
                },
                { label: t("pages.type"), cell: (row) => words(row.type) },
                { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
                { label: t("pages.role"), cell: (row) => (row.role ? words(row.role) : "–") },
                { label: t("pages.languages"), cell: (row) => row.locales.join(", ") },
                { label: t("common.updated"), cell: (row) => dateTime(row.updated_at) },
              ]}
            />
            <Pager offset={offset} limit={LOG_PAGE} count={count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

export const config = defineRouteConfig({ label: "menu.pages", translationNs: "moduler" });
