import { Text } from "@medusajs/ui";
import { api, useAction } from "./api";
import { dateTime, words } from "./format";
import { FormDrawer, Status } from "./ui";

const STAGES = ["RECEIVED", "PREPARING", "SHIPPED", "DELIVERED"] as const;

export interface SupplierOrderRow {
  id: string;
  order_id: string;
  order_number?: number;
  handoff_status: string;
  stage: string | null;
  supplier_status: string | null;
  on_hold: boolean;
  hold_reason: string | null;
  supplier_ref: string | null;
  last_error: string | null;
  estimated_delivery_from: string;
  estimated_delivery_to: string;
  created_at: string;
  shipping_method: { name: string; supplier_code: string };
  lines: {
    id: string;
    quantity: number;
    supplier_product: { supplier_sku: string };
  }[];
  shipments: {
    id: string;
    carrier: string;
    tracking_number: string;
    tracking_url: string | null;
  }[];
  stage_events: { id: string; stage: string; source: string; occurred_at: string }[];
  recipient?: Record<string, string | null | undefined>;
}

/** What must be typed in the supplier's portal: products, method and address. */
export function PortalDetails({ order }: { order: SupplierOrderRow }) {
  return (
    <div className="flex flex-col gap-2">
      <ul>
        {order.lines.map((line) => (
          <li key={line.id}>
            {line.quantity} × {line.supplier_product.supplier_sku}
          </li>
        ))}
      </ul>
      <Text size="small">
        {order.shipping_method.name} ({order.shipping_method.supplier_code})
      </Text>
      {order.recipient && (
        <address className="whitespace-pre-line not-italic">
          {Object.values(order.recipient).filter(Boolean).join("\n")}
        </address>
      )}
    </div>
  );
}

/** Where a supplier order is, with its tracking links. */
export function Progress({ order }: { order: SupplierOrderRow }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="flex flex-wrap gap-1">
        <Status code={order.handoff_status} />
        {order.stage && <Status code={order.stage} />}
        {order.on_hold && <Status code="ON_HOLD" />}
      </div>
      {(order.hold_reason ?? order.last_error) && (
        <Text size="small">{order.hold_reason ?? order.last_error}</Text>
      )}
      {order.shipments.map((shipment) => (
        <Text key={shipment.id} size="small">
          {shipment.carrier}{" "}
          {shipment.tracking_url ? (
            <a href={shipment.tracking_url} target="_blank" rel="noreferrer" className="underline">
              {shipment.tracking_number}
            </a>
          ) : (
            shipment.tracking_number
          )}
        </Text>
      ))}
    </div>
  );
}

/** The dates of each stage, and who or what reported it. */
export function StageHistory({ order }: { order: SupplierOrderRow }) {
  return (
    <ol>
      {[...order.stage_events]
        .sort((a, b) => a.occurred_at.localeCompare(b.occurred_at))
        .map((event) => (
          <li key={event.id}>
            {words(event.stage)}: {dateTime(event.occurred_at)} ({event.source})
          </li>
        ))}
    </ol>
  );
}

/** The forms an operator needs when the supplier's API does not do the work. */
export function SupplierOrderActions(props: { order: SupplierOrderRow; onDone: () => void }) {
  const { order, onDone } = props;
  const { run } = useAction(onDone);
  if (order.handoff_status === "IN_MANUAL_QUEUE") {
    return (
      <FormDrawer
        button="Placed by hand"
        title="Record the order placed in the supplier's portal"
        fields={[{ name: "supplier_ref", label: "Reference given by the supplier" }]}
        onSubmit={(body) =>
          run(
            () => api(`supplier-orders/${order.id}/placed`, { method: "POST", body }),
            "The order left the queue",
          )
        }
      >
        <PortalDetails order={order} />
      </FormDrawer>
    );
  }
  if (order.handoff_status !== "SUBMITTED" || order.stage === "DELIVERED") return null;
  return (
    <FormDrawer
      button="Update progress"
      title="Enter the progress read in the supplier's portal"
      description="The customer sees the new stage at once and gets the usual emails."
      fields={[
        {
          name: "stage",
          label: "Stage",
          type: "select",
          options: STAGES.slice(order.stage ? STAGES.indexOf(order.stage as never) : 0),
        },
        { name: "carrier", label: "Carrier", required: false },
        { name: "tracking_number", label: "Tracking number", required: false },
        { name: "tracking_url", label: "Tracking link", type: "url", required: false },
      ]}
      onSubmit={(body) =>
        run(
          () => api(`supplier-orders/${order.id}/progress`, { method: "POST", body }),
          "Progress saved",
        )
      }
    />
  );
}
