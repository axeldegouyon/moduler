import { defineRouteConfig } from "@medusajs/admin-sdk";
import { Button, Text } from "@medusajs/ui";
import { useState } from "react";
import { api, useAction, useApi } from "../../../lib/api";
import { dateTime } from "../../../lib/format";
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
  const [status, setStatus] = useState("PENDING");
  const [offset, setOffset] = useState(0);
  const reviews = useApi<{ reviews: ReviewRow[]; count: number }>(
    `reviews?status=${status}&limit=${LIMIT}&offset=${offset}`,
  );
  const { isRunning, run } = useAction(reviews.reload);
  const decide = (id: string, decision: "PUBLISHED" | "REJECTED") => () =>
    run(
      () => api(`reviews/${id}`, { method: "POST", body: { decision } }),
      decision === "PUBLISHED" ? "Review published" : "Review rejected",
    );
  return (
    <Panel
      title="Reviews"
      actions={
        <Choice
          label="Status"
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
        Publish honest reviews whatever the rating. Reject only what breaks the published rules:
        insults, personal data, spam, or a review of something else.
      </Text>
      <Ready of={reviews}>
        {(data) => (
          <>
            <DataTable
              rows={data.reviews}
              empty="No review here."
              columns={[
                { label: "Rating", cell: (row) => `${row.rating} / 5` },
                {
                  label: "Review",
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
                  label: "Photos",
                  cell: (row) => (
                    <div className="flex gap-1">
                      {row.photos.map((photo) => (
                        <a key={photo.id} href={photo.url} target="_blank" rel="noreferrer">
                          <img src={photo.url} alt="Sent by the customer" width={64} height={64} />
                        </a>
                      ))}
                    </div>
                  ),
                },
                {
                  label: "Product",
                  cell: (row) => (
                    <a href={`/app/products/${row.product_id}`} className="underline">
                      Open
                    </a>
                  ),
                },
                {
                  label: "Actions",
                  cell: (row) => (
                    <div className="flex flex-wrap gap-2">
                      {row.status !== "PUBLISHED" && (
                        <Button
                          size="small"
                          disabled={isRunning || !row.publish_consent}
                          onClick={decide(row.id, "PUBLISHED")}
                        >
                          Publish
                        </Button>
                      )}
                      {row.status !== "REJECTED" && (
                        <Button
                          size="small"
                          variant="secondary"
                          disabled={isRunning}
                          onClick={decide(row.id, "REJECTED")}
                        >
                          Reject
                        </Button>
                      )}
                      <ConfirmButton
                        button="Delete"
                        title="Delete this review?"
                        description="The review and its photos are deleted for good."
                        disabled={isRunning}
                        onConfirm={() =>
                          run(
                            () => api(`reviews/${row.id}`, { method: "DELETE" }),
                            "Review deleted",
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

export const config = defineRouteConfig({ label: "Reviews" });
