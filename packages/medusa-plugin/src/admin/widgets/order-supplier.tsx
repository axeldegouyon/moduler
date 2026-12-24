import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminOrder, DetailWidgetProps } from "@medusajs/framework/types";
import { useApi } from "../lib/api";
import { dateTime } from "../lib/format";
import {
  Progress,
  StageHistory,
  SupplierOrderActions,
  type SupplierOrderRow,
} from "../lib/supplier-order";
import { DataTable, Panel, Ready } from "../lib/ui";

interface WithdrawalRow {
  id: string;
  customer_name: string;
  confirmation_email: string;
  submitted_at: string;
  acknowledged_at: string | null;
  lines: { id: string; order_line_item_id: string; quantity: number }[];
}

/** The supplier's progress and the customer's withdrawals, on the page of an order. */
export default function OrderSupplierWidget({ data: order }: DetailWidgetProps<AdminOrder>) {
  const supplierOrders = useApi<{ supplier_orders: SupplierOrderRow[] }>(
    `supplier-orders?order_id=${order.id}`,
  );
  const withdrawals = useApi<{ withdrawals: WithdrawalRow[] }>(`withdrawals?order_id=${order.id}`);
  const titleOf = (lineId: string) =>
    order.items?.find((item) => item.id === lineId)?.title ?? "Deleted item";
  return (
    <>
      <Panel title="Supplier">
        <Ready of={supplierOrders}>
          {(data) => (
            <DataTable
              rows={data.supplier_orders}
              empty="Not sent to the supplier yet."
              columns={[
                { label: "Reference", cell: (row) => row.supplier_ref ?? "–" },
                { label: "Progress", cell: (row) => <Progress order={row} /> },
                { label: "History", cell: (row) => <StageHistory order={row} /> },
                {
                  label: "Expected",
                  cell: (row) => `${row.estimated_delivery_from} to ${row.estimated_delivery_to}`,
                },
                {
                  label: "Actions",
                  cell: (row) => (
                    <SupplierOrderActions order={row} onDone={supplierOrders.reload} />
                  ),
                },
              ]}
            />
          )}
        </Ready>
      </Panel>
      <Panel title="Withdrawals">
        <Ready of={withdrawals}>
          {(data) => (
            <DataTable
              rows={data.withdrawals}
              empty="The customer did not withdraw."
              columns={[
                { label: "Submitted", cell: (row) => dateTime(row.submitted_at) },
                { label: "Name", cell: (row) => row.customer_name },
                { label: "Email", cell: (row) => row.confirmation_email },
                {
                  label: "Items",
                  cell: (row) => (
                    <ul>
                      {row.lines.map((line) => (
                        <li key={line.id}>
                          {line.quantity} × {titleOf(line.order_line_item_id)}
                        </li>
                      ))}
                    </ul>
                  ),
                },
                { label: "Acknowledged", cell: (row) => dateTime(row.acknowledged_at) },
              ]}
            />
          )}
        </Ready>
      </Panel>
    </>
  );
}

export const config = defineWidgetConfig({ zone: "order.details.after" });
