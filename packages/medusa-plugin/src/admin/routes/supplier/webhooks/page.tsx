import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Checkbox, Code, Label, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { useText } from "../../../lib/text";
import { ConfirmButton, DataTable, FormDrawer, Pager, Panel, Ready, Status } from "../../../lib/ui";

const LIMIT = 50;

interface EndpointRow {
  id: string;
  url: string;
  event_types: string[];
  purpose: string;
  is_active: boolean;
  consecutive_failures: number;
}

interface DeliveryRow {
  id: string;
  event_name: string;
  status: string;
  attempts: number;
  response_code: number | null;
  occurred_at: string;
  sent_at: string | null;
}

/** The form of an endpoint, new or not. */
function EndpointForm(props: {
  row?: EndpointRow;
  eventNames: string[];
  onSubmit: (body: object) => Promise<boolean>;
}) {
  const { row, eventNames, onSubmit } = props;
  const { t } = useText();
  const [chosen, setChosen] = useState<string[]>(row?.event_types ?? []);
  return (
    <FormDrawer
      primary={!row}
      button={row ? t("common.edit") : t("webhooks.add")}
      title={row ? t("webhooks.edit") : t("webhooks.add")}
      fields={[
        { name: "url", label: t("webhooks.url"), type: "url", value: row?.url },
        {
          name: "purpose",
          label: t("webhooks.purpose"),
          type: "select",
          options: ["OPERATIONS", "MARKETING"],
          value: row?.purpose,
          hint: t("webhooks.purposeHint"),
        },
      ]}
      onSubmit={(values) => onSubmit({ ...values, event_types: chosen })}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm">{t("webhooks.events")}</legend>
        {eventNames.map((name) => (
          <div key={name} className="flex items-center gap-2">
            <Checkbox
              id={`event-${name}`}
              checked={chosen.includes(name)}
              onCheckedChange={(checked) =>
                setChosen(checked ? [...chosen, name] : chosen.filter((other) => other !== name))
              }
            />
            <Label htmlFor={`event-${name}`} size="small">
              {name}
            </Label>
          </div>
        ))}
      </fieldset>
    </FormDrawer>
  );
}

/** What was sent to an endpoint, with a way to send it again. */
function Deliveries({ endpoint }: { endpoint: EndpointRow }) {
  const { t, dateTime } = useText();
  const [offset, setOffset] = useState(0);
  const log = useApi<{ deliveries: DeliveryRow[]; count: number }>(
    `webhooks/${endpoint.id}/deliveries?limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(log.reload);
  return (
    <Panel
      title={t("webhooks.deliveriesTo", { url: endpoint.url })}
      actions={
        <Button size="small" variant="secondary" onClick={log.reload}>
          {t("webhooks.refresh")}
        </Button>
      }
    >
      <Ready of={log}>
        {(data) => (
          <>
            <DataTable
              rows={data.deliveries}
              empty={t("webhooks.noDeliveries")}
              columns={[
                { label: t("webhooks.event"), cell: (row) => row.event_name },
                { label: t("webhooks.happened"), cell: (row) => dateTime(row.occurred_at) },
                { label: t("common.status"), cell: (row) => <Status code={row.status} /> },
                { label: t("webhooks.attempts"), cell: (row) => row.attempts },
                { label: t("webhooks.answer"), cell: (row) => row.response_code ?? "–" },
                { label: t("webhooks.sent"), cell: (row) => dateTime(row.sent_at) },
                {
                  label: t("common.actions"),
                  cell: (row) =>
                    row.status !== "PENDING" && (
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() =>
                          run(
                            () => api(`deliveries/${row.id}/resend`, { method: "POST" }),
                            t("webhooks.resent"),
                          )
                        }
                      >
                        {t("webhooks.resend")}
                      </Button>
                    ),
                },
              ]}
            />
            <Pager offset={offset} limit={LIMIT} count={data.count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

/** Addresses of other tools that receive the store's events. */
export default function WebhooksPage() {
  const { t } = useText();
  const endpoints = useApi<{ endpoints: EndpointRow[]; event_names: string[] }>("webhooks");
  const { isRunning, run } = useAction(endpoints.reload);
  const [secret, setSecret] = useState<string | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const opened = endpoints.data?.endpoints.find((endpoint) => endpoint.id === openId);
  const change = (id: string, body: object, success: string) =>
    run(() => api(`webhooks/${id}`, { method: "POST", body }), success);
  return (
    <div className="flex flex-col gap-3">
      <Panel
        title={t("menu.webhooks")}
        actions={
          endpoints.data && (
            <EndpointForm
              eventNames={endpoints.data.event_names}
              onSubmit={(body) =>
                run(async () => {
                  const created = await api<{ secret: string }>("webhooks", {
                    method: "POST",
                    body,
                  });
                  setSecret(created.secret);
                }, t("webhooks.added"))
              }
            />
          )
        }
      >
        {secret && (
          <div className="flex flex-wrap items-center gap-2 px-6 py-4" role="status">
            <Text>{t("webhooks.secret")}</Text>
            <Code>{secret}</Code>
            <Button size="small" variant="secondary" onClick={() => setSecret(null)}>
              {t("webhooks.done")}
            </Button>
          </div>
        )}
        <Ready of={endpoints}>
          {(data) => (
            <DataTable
              rows={data.endpoints}
              empty={t("webhooks.none")}
              columns={[
                { label: t("webhooks.address"), cell: (row) => row.url },
                { label: t("webhooks.events"), cell: (row) => row.event_types.join(", ") },
                { label: t("webhooks.purpose"), cell: (row) => <Status code={row.purpose} /> },
                {
                  label: t("webhooks.state"),
                  cell: (row) => (
                    <>
                      <Status code={row.is_active ? "ACTIVE" : "OFF"} />
                      {row.consecutive_failures > 0 &&
                        ` ${t("webhooks.failures", { count: row.consecutive_failures })}`}
                    </>
                  ),
                },
                {
                  label: t("common.actions"),
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      <EndpointForm
                        row={row}
                        eventNames={data.event_names}
                        onSubmit={(body) => change(row.id, body, t("webhooks.saved"))}
                      />
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() =>
                          change(
                            row.id,
                            { is_active: !row.is_active },
                            row.is_active ? t("webhooks.turnedOff") : t("webhooks.turnedOn"),
                          )
                        }
                      >
                        {row.is_active ? t("webhooks.turnOff") : t("webhooks.turnOn")}
                      </Button>
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() =>
                          run(async () => {
                            const { accepted, responseCode } = await api<{
                              accepted: boolean;
                              responseCode: number | null;
                            }>(`webhooks/${row.id}/test`, { method: "POST" });
                            if (!accepted) {
                              throw new Error(
                                t("webhooks.testRefused", {
                                  answer: responseCode ?? t("webhooks.noAnswer"),
                                }),
                              );
                            }
                          }, t("webhooks.testAccepted"))
                        }
                      >
                        {t("webhooks.test")}
                      </Button>
                      <Button
                        size="small"
                        variant="secondary"
                        onClick={() => setOpenId(row.id === openId ? null : row.id)}
                      >
                        {t("webhooks.deliveries")}
                      </Button>
                      <ConfirmButton
                        button={t("webhooks.newSecret")}
                        title={t("webhooks.newSecretTitle")}
                        description={t("webhooks.newSecretText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(async () => {
                            const answer = await api<{ secret: string }>(
                              `webhooks/${row.id}/secret`,
                              { method: "POST" },
                            );
                            setSecret(answer.secret);
                          }, t("webhooks.newSecretDone"))
                        }
                      />
                      <ConfirmButton
                        button={t("common.delete")}
                        title={t("webhooks.deleteTitle")}
                        description={t("webhooks.deleteText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`webhooks/${row.id}`, { method: "DELETE" }),
                            t("webhooks.deleted"),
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
      {opened && <Deliveries key={opened.id} endpoint={opened} />}
    </div>
  );
}

export const config = defineRouteConfig({ label: "menu.webhooks", translationNs: "moduler" });
