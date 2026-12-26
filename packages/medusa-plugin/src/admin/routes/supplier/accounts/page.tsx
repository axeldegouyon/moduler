import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Text } from "@medusajs/ui";
import { api, useAction, useApi } from "../../../lib/api";
import { LOG_PAGE, LogSearch, useLogSearch } from "../../../lib/log-search";
import { useText } from "../../../lib/text";
import {
  ConfirmButton,
  DataTable,
  type Field,
  FormDrawer,
  Pager,
  Panel,
  Ready,
  Status,
} from "../../../lib/ui";

const ROLES = ["OWNER", "MANAGER", "SUPPORT"] as const;

interface AccountRow {
  id: string;
  email: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  role: string;
  status: "ACTIVE" | "INVITED";
}

interface SignInRow {
  id: string;
  actor_type: string;
  email: string | null;
  method: string;
  outcome: string;
  ip_address: string | null;
  device: string | null;
  occurred_at: string;
}

/** Who signed in to the store, and who tried to. */
function SignIns() {
  const { t, words, dateTime } = useText();
  const { query, offset, setOffset, search } = useLogSearch();
  const log = useApi<{ sign_ins: SignInRow[]; count: number }>(`logs/auth?${query}`);
  return (
    <Panel title={t("accounts.signIns")}>
      <LogSearch
        label={t("accounts.signInsSearch")}
        outcomes={["SUCCEEDED", "FAILED", "DELAYED"]}
        onSearch={search}
      />
      <Ready of={log}>
        {({ sign_ins, count }) => (
          <>
            <DataTable
              rows={sign_ins}
              empty={t("accounts.noSignIns")}
              columns={[
                { label: t("common.date"), cell: (row) => dateTime(row.occurred_at) },
                {
                  label: t("accounts.who"),
                  cell: (row) => `${row.email ?? "–"} (${words(row.actor_type)})`,
                },
                { label: t("accounts.method"), cell: (row) => words(row.method) },
                { label: t("common.status"), cell: (row) => <Status code={row.outcome} /> },
                { label: t("accounts.ip"), cell: (row) => row.ip_address ?? "–" },
                {
                  label: t("accounts.device"),
                  cell: (row) => <span className="break-words text-xs">{row.device ?? "–"}</span>,
                },
              ]}
            />
            <Pager offset={offset} limit={LOG_PAGE} count={count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

/** The people who use the admin, what they may do, and their sign-ins. */
export default function AccountsPage() {
  const { t } = useText();
  const loaded = useApi<{ accounts: AccountRow[] }>("accounts");
  const { isRunning, run } = useAction(loaded.reload);
  const fields = (row?: AccountRow): Field[] => [
    { name: "email", label: t("common.email"), type: "email", value: row?.email },
    ...(row?.status === "ACTIVE"
      ? [
          {
            name: "first_name",
            label: t("accounts.firstName"),
            value: row.first_name,
            required: false,
          },
          {
            name: "last_name",
            label: t("accounts.lastName"),
            value: row.last_name,
            required: false,
          },
        ]
      : []),
    { name: "phone", label: t("common.phone"), value: row?.phone, required: false },
    {
      name: "role",
      label: t("accounts.role"),
      type: "select",
      options: ROLES,
      value: row?.role ?? "SUPPORT",
    },
  ];
  /** Send only what changed; a field that was emptied becomes null. */
  const change = (row: AccountRow, values: Record<string, string>) => {
    const changes = Object.fromEntries(
      fields(row).flatMap(({ name }) => {
        const value = values[name] ?? null;
        return value === (row[name as keyof AccountRow] ?? null) ? [] : [[name, value]];
      }),
    );
    if (Object.keys(changes).length === 0) return Promise.resolve(true);
    return run(
      () => api(`accounts/${row.id}`, { method: "POST", body: changes }),
      t("accounts.saved"),
    );
  };
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">{t("accounts.intro")}</Text>
      <Panel
        title={t("menu.accounts")}
        actions={
          loaded.data && (
            <FormDrawer
              primary
              button={t("accounts.invite")}
              title={t("accounts.invite")}
              description={t("accounts.inviteText")}
              fields={fields()}
              onSubmit={(body) =>
                run(() => api("accounts", { method: "POST", body }), t("accounts.invited"))
              }
            />
          )
        }
      >
        <Ready of={loaded}>
          {({ accounts }) => (
            <DataTable
              rows={accounts}
              empty={t("accounts.none")}
              columns={[
                {
                  label: t("common.name"),
                  cell: (row) => [row.first_name, row.last_name].filter(Boolean).join(" ") || "–",
                },
                { label: t("common.email"), cell: (row) => row.email },
                { label: t("common.phone"), cell: (row) => row.phone ?? "–" },
                { label: t("accounts.role"), cell: (row) => <Status code={row.role} /> },
                { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
                {
                  label: t("common.actions"),
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      <FormDrawer
                        button={t("common.edit")}
                        title={t("accounts.edit")}
                        fields={fields(row)}
                        onSubmit={(values) => change(row, values)}
                      />
                      {row.status === "INVITED" && (
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={isRunning}
                          onClick={() =>
                            run(
                              () => api(`accounts/${row.id}/resend`, { method: "POST" }),
                              t("accounts.invited"),
                            )
                          }
                        >
                          {t("accounts.resend")}
                        </Button>
                      )}
                      <ConfirmButton
                        button={t("accounts.remove")}
                        title={t("accounts.removeTitle", { email: row.email })}
                        description={t("accounts.removeText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`accounts/${row.id}`, { method: "DELETE" }),
                            t("accounts.removed"),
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
      <SignIns />
    </div>
  );
}

export const config = defineRouteConfig({ label: "menu.accounts", translationNs: "moduler" });
