import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { useText } from "../../../lib/text";
import { Choice, ConfirmButton, DataTable, Pager, Panel, Ready } from "../../../lib/ui";

const LIMIT = 50;

interface ReviewRow {
  id: string;
  product_id: string;
  rating: number;
  title: string | null;
  body: string;
  display_name: string;
  locale: string;
  publish_consent: boolean;
  status: string;
  created_at: string;
  photos: { id: string; url: string }[];
}

/** Reviews to publish or reject. */
export default function ReviewsPage() {
  const { t, dateTime } = useText();
  const [status, setStatus] = useState("PENDING");
  const [offset, setOffset] = useState(0);
  const reviews = useApi<{ reviews: ReviewRow[]; count: number }>(
    `reviews?status=${status}&limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(reviews.reload);
  const decide = (id: string, decision: "PUBLISHED" | "REJECTED") => () =>
    run(
      () => api(`reviews/${id}`, { method: "POST", body: { decision } }),
      decision === "PUBLISHED" ? t("reviews.published") : t("reviews.rejected"),
    );
  return (
    <Panel
      title={t("menu.reviews")}
      actions={
        <Choice
          label={t("common.status")}
          value={status}
          options={["PENDING", "PUBLISHED", "REJECTED"]}
          onChange={(value) => {
            setStatus(value);
            setOffset(0);
          }}
        />
      }
    >
      <Text className="px-6 py-3" size="small">
        {t("reviews.rules")}
      </Text>
      <Ready of={reviews}>
        {(data) => (
          <>
            <DataTable
              rows={data.reviews}
              empty={t("reviews.none")}
              columns={[
                { label: t("reviews.rating"), cell: (row) => `${row.rating} / 5` },
                {
                  label: t("reviews.review"),
                  cell: (row) => (
                    <div className="max-w-md whitespace-pre-line">
                      <strong>{row.title}</strong>
                      <p>{row.body}</p>
                      <Text size="small" className="text-ui-fg-subtle">
                        {row.display_name}, {row.locale}, {dateTime(row.created_at)}
                      </Text>
                    </div>
                  ),
                },
                {
                  label: t("reviews.photos"),
                  cell: (row) => (
                    <div className="flex gap-1">
                      {row.photos.map((photo) => (
                        <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer">
                          <img src={photo.url} alt={t("reviews.photo")} width={64} height={64} />
                        </a>
                      ))}
                    </div>
                  ),
                },
                {
                  label: t("common.product"),
                  cell: (row) => (
                    <a href={`/app/products/${row.product_id}`} className="underline">
                      {t("common.open")}
                    </a>
                  ),
                },
                {
                  label: t("common.actions"),
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      {row.status !== "PUBLISHED" && (
                        <Button
                          size="small"
                          disabled={isRunning || !row.publish_consent}
                          onClick={decide(row.id, "PUBLISHED")}
                        >
                          {t("reviews.publish")}
                        </Button>
                      )}
                      {row.status !== "REJECTED" && (
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={isRunning}
                          onClick={decide(row.id, "REJECTED")}
                        >
                          {t("reviews.reject")}
                        </Button>
                      )}
                      <ConfirmButton
                        button={t("common.delete")}
                        title={t("reviews.deleteTitle")}
                        description={t("reviews.deleteText")}
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`reviews/${row.id}`, { method: "DELETE" }),
                            t("reviews.deleted"),
                          )
                        }
                      />
                    </div>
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

export const config = defineRouteConfig({ label: "menu.reviews", translationNs: "moduler" });
