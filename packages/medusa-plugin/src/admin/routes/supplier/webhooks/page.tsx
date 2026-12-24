import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Checkbox, Code, Label, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { dateTime } from "../../../lib/format";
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
  const [chosen, setChosen] = useState<string[]>(row?.event_types ?? []);
  return (
    <FormDrawer
      primary={!row}
      button={row ? "Edit" : "Add an endpoint"}
      title={row ? "Edit the endpoint" : "Add an endpoint"}
      fields={[
        { name: "url", label: "Address (HTTPS)", type: "url", value: row?.url },
        {
          name: "purpose",
          label: "Purpose",
          type: "select",
          options: ["OPERATIONS", "MARKETING"],
          value: row?.purpose,
          hint: "A marketing tool receives only the events of people who accepted marketing.",
        },
      ]}
      onSubmit={(values) => onSubmit({ ...values, event_types: chosen })}
    >
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm">Events</legend>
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
  const [offset, setOffset] = useState(0);
  const log = useApi<{ deliveries: DeliveryRow[]; count: number }>(
    `webhooks/${endpoint.id}/deliveries?limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(log.reload);
  return (
    <Panel
      title={`Deliveries to ${endpoint.url}`}
      actions={
        <Button size="small" variant="secondary" onClick={log.reload}>
          Refresh
        </Button>
      }
    >
      <Ready of={log}>
        {(data) => (
          <>
            <DataTable
              rows={data.deliveries}
              empty="Nothing was sent yet."
              columns={[
                { label: "Event", cell: (row) => row.event_name },
                { label: "Happened", cell: (row) => dateTime(row.occurred_at) },
                { label: "Status", cell: (row) => <Status code={row.status} /> },
                { label: "Attempts", cell: (row) => row.attempts },
                { label: "Answer", cell: (row) => row.response_code ?? "–" },
                { label: "Sent", cell: (row) => dateTime(row.sent_at) },
                {
                  label: "Actions",
                  cell: (row) =>
                    row.status !== "PENDING" && (
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() =>
                          run(
                            () => api(`deliveries/${row.id}/resend`, { method: "POST" }),
                            "It is sent again within a minute",
                          )
                        }
                      >
                        Send again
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
        title="Outgoing webhooks"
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
                }, "Endpoint added")
              }
            />
          )
        }
      >
        {secret && (
          <div className="flex flex-wrap items-center gap-2 px-6 py-4" role="status">
            <Text>Copy the signing secret now, it is not shown again:</Text>
            <Code>{secret}</Code>
            <Button size="small" variant="secondary" onClick={() => setSecret(null)}>
              Done
            </Button>
          </div>
        )}
        <Ready of={endpoints}>
          {(data) => (
            <DataTable
              rows={data.endpoints}
              empty="No tool receives events yet."
              columns={[
                { label: "Address", cell: (row) => row.url },
                { label: "Events", cell: (row) => row.event_types.join(", ") },
                { label: "Purpose", cell: (row) => <Status code={row.purpose} /> },
                {
                  label: "State",
                  cell: (row) => (
                    <>
                      <Status code={row.is_active ? "ACTIVE" : "OFF"} />
                      {row.consecutive_failures > 0 && ` ${row.consecutive_failures} failures`}
                    </>
                  ),
                },
                {
                  label: "Actions",
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      <EndpointForm
                        row={row}
                        eventNames={data.event_names}
                        onSubmit={(body) => change(row.id, body, "Endpoint saved")}
                      />
                      <Button
                        size="small"
                        variant="secondary"
                        disabled={isRunning}
                        onClick={() =>
                          change(
                            row.id,
                            { is_active: !row.is_active },
                            row.is_active ? "Endpoint turned off" : "Endpoint turned on",
                          )
                        }
                      >
                        {row.is_active ? "Turn off" : "Turn on"}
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
                                `The endpoint refused the test (${responseCode ?? "no answer"})`,
                              );
                            }
                          }, "The endpoint accepted the test")
                        }
                      >
                        Send a test
                      </Button>
                      <Button
                        size="small"
                        variant="secondary"
                        onClick={() => setOpenId(row.id === openId ? null : row.id)}
                      >
                        Deliveries
                      </Button>
                      <ConfirmButton
                        button="New secret"
                        title="Replace the signing secret?"
                        description="The old secret stops working at once."
                        disabled={isRunning}
                        onConfirm={() =>
                          run(async () => {
                            const answer = await api<{ secret: string }>(
                              `webhooks/${row.id}/secret`,
                              { method: "POST" },
                            );
                            setSecret(answer.secret);
                          }, "Secret replaced")
                        }
                      />
                      <ConfirmButton
                        button="Delete"
                        title="Delete this endpoint?"
                        description="Its delivery log is deleted too."
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`webhooks/${row.id}`, { method: "DELETE" }),
                            "Endpoint deleted",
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

export const config = defineRouteConfig({ label: "Outgoing webhooks" });
