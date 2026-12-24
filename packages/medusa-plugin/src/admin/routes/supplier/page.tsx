import { defineRouteConfig } from "@medusajs/admin-sdk";
import { BuildingStorefront } from "@medusajs/icons";
import { Button, Switch, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import { api, useAction, useApi } from "../../lib/api";
import { dateTime, money } from "../../lib/format";
import {
  PortalDetails,
  Progress,
  SupplierOrderActions,
  type SupplierOrderRow,
} from "../../lib/supplier-order";
import { DataTable, FormDrawer, Pager, Panel, Ready } from "../../lib/ui";

const LIMIT = 50;
const COLUMNS = "sku,supplier_sku,unit_cost,currency_code,stock";

interface SupplierAnswer {
  supplier: {
    name: string;
    products: {
      id: string;
      supplier_sku: string;
      unit_cost: number;
      currency_code: string;
      stock_qty: number | null;
      synced_at: string | null;
    }[];
    shipping_methods: {
      id: string;
      name: string;
      supplier_code: string;
      is_active: boolean;
      rates: { synced_at: string }[];
    }[];
  } | null;
}

/** Supplier orders, first those that wait for an operator. */
function Orders() {
  const [isQueue, setQueue] = useState(true);
  const [offset, setOffset] = useState(0);
  const orders = useApi<{ supplier_orders: SupplierOrderRow[]; count: number }>(
    `supplier-orders?queue=${isQueue}&limit=${LIMIT}&offset=${offset}`,
  );
  const switchId = useId();
  return (
    <Panel
      title="Supplier orders"
      actions={
        <>
          <label htmlFor={switchId}>Only orders to place by hand</label>
          <Switch
            id={switchId}
            checked={isQueue}
            onCheckedChange={(checked) => {
              setQueue(checked);
              setOffset(0);
            }}
          />
        </>
      }
    >
      <Ready of={orders}>
        {({ supplier_orders, count }) => (
          <>
            <DataTable
              rows={supplier_orders}
              empty={isQueue ? "No order waits for you." : "No supplier order yet."}
              columns={[
                {
                  label: "Order",
                  cell: (row) => (
                    <a href={`/app/orders/${row.order_id}`} className="underline">
                      #{row.order_number}
                    </a>
                  ),
                },
                { label: "Created", cell: (row) => dateTime(row.created_at) },
                { label: "Content", cell: (row) => <PortalDetails order={row} /> },
                { label: "Progress", cell: (row) => <Progress order={row} /> },
                { label: "Supplier reference", cell: (row) => row.supplier_ref ?? "–" },
                {
                  label: "Actions",
                  cell: (row) => <SupplierOrderActions order={row} onDone={orders.reload} />,
                },
              ]}
            />
            <Pager offset={offset} limit={LIMIT} count={count} onChange={setOffset} />
          </>
        )}
      </Ready>
    </Panel>
  );
}

/** The supplier's products and shipping methods, with the ways to refresh them. */
function Catalog() {
  const supplier = useApi<SupplierAnswer>("supplier");
  const { isRunning, run } = useAction(supplier.reload);
  const sync = (what: "rates" | "catalog") => () =>
    run(() => api("supplier/sync", { method: "POST", body: { what } }), "Up to date");
  return (
    <Panel
      title={supplier.data?.supplier?.name ?? "Supplier"}
      actions={
        <>
          <Button size="small" variant="secondary" disabled={isRunning} onClick={sync("rates")}>
            Sync shipping rates
          </Button>
          <Button size="small" variant="secondary" disabled={isRunning} onClick={sync("catalog")}>
            Sync stock and costs
          </Button>
          <FormDrawer
            button="Map a product"
            title="Map a variant to a supplier product"
            fields={[
              { name: "sku", label: "SKU in the store" },
              { name: "supplier_sku", label: "Supplier's SKU" },
              { name: "unit_cost", label: "Unit cost", type: "number", min: 0, step: "any" },
              { name: "currency_code", label: "Currency", value: "eur" },
              { name: "stock", label: "Stock", type: "number", min: 0, required: false },
            ]}
            onSubmit={(values) =>
              run(
                () =>
                  api("supplier/products", {
                    method: "POST",
                    body: { products: [{ ...values, stock: values.stock ?? null }] },
                  }),
                "Product mapped",
              )
            }
          />
          <FormDrawer
            button="Import a CSV"
            title="Import supplier products"
            description={`Columns: ${COLUMNS}. Nothing is saved if a line is wrong.`}
            fields={[{ name: "file", label: "File", type: "file" }]}
            onSubmit={(_values, form) =>
              run(async () => {
                const file = new FormData(form).get("file") as File;
                await api("supplier/products", {
                  method: "POST",
                  body: { csv: await file.text() },
                });
              }, "Products imported")
            }
          />
        </>
      }
    >
      <Ready of={supplier}>
        {({ supplier: found }) => (
          <>
            <DataTable
              rows={found?.products ?? []}
              empty="No product is mapped yet."
              columns={[
                { label: "Supplier SKU", cell: (row) => row.supplier_sku },
                { label: "Unit cost", cell: (row) => money(row.unit_cost, row.currency_code) },
                { label: "Stock", cell: (row) => row.stock_qty ?? "Not followed" },
                { label: "Updated", cell: (row) => dateTime(row.synced_at) },
              ]}
            />
            <DataTable
              rows={found?.shipping_methods ?? []}
              empty="No shipping method yet: sync the rates."
              columns={[
                { label: "Shipping method", cell: (row) => row.name },
                { label: "Code", cell: (row) => row.supplier_code },
                { label: "Offered", cell: (row) => (row.is_active ? "Yes" : "No") },
                { label: "Rates", cell: (row) => row.rates.length },
                { label: "Updated", cell: (row) => dateTime(row.rates[0]?.synced_at) },
              ]}
            />
          </>
        )}
      </Ready>
    </Panel>
  );
}

/** Orders sent to the supplier, and its catalog. */
export default function SupplierPage() {
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">
        Orders go to the supplier by themselves. Those it refused wait here for you.
      </Text>
      <Orders />
      <Catalog />
    </div>
  );
}

export const config = defineRouteConfig({ label: "Store operations", icon: BuildingStorefront });
