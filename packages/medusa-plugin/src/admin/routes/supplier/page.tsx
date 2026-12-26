import { defineRouteConfig } from "@medusajs/admin-sdk";
import { BuildingStorefront } from "@medusajs/icons";
import { Button, Switch, Text } from "@medusajs/ui";
import { useId, useState } from "react";
import { api, useAction, useApi } from "../../lib/api";
import {
  PortalDetails,
  Progress,
  SupplierOrderActions,
  type SupplierOrderRow,
} from "../../lib/supplier-order";
import { useText } from "../../lib/text";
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
  const { t, dateTime } = useText();
  const [isQueue, setQueue] = useState(true);
  const [offset, setOffset] = useState(0);
  const orders = useApi<{ supplier_orders: SupplierOrderRow[]; count: number }>(
    `supplier-orders?queue=${isQueue}&limit=${LIMIT}&offset=${offset}`,
  );
  const switchId = useId();
  return (
    <Panel
      title={t("supplierPage.orders")}
      actions={
        <>
          <label htmlFor={switchId}>{t("supplierPage.onlyQueue")}</label>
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
              empty={isQueue ? t("supplierPage.emptyQueue") : t("supplierPage.noOrders")}
              columns={[
                {
                  label: t("common.order"),
                  cell: (row) => (
                    <a href={`/app/orders/${row.order_id}`} className="underline">
                      #{row.order_number}
                    </a>
                  ),
                },
                { label: t("supplierPage.created"), cell: (row) => dateTime(row.created_at) },
                { label: t("supplierPage.content"), cell: (row) => <PortalDetails order={row} /> },
                { label: t("orderPage.progress"), cell: (row) => <Progress order={row} /> },
                { label: t("supplierPage.supplierRef"), cell: (row) => row.supplier_ref ?? "–" },
                {
                  label: t("common.actions"),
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
  const { t, dateTime, money } = useText();
  const suppliers = useApi<{ suppliers: { id: string; name: string }[] }>("suppliers");
  const [chosen, setChosen] = useState<string>();
  // The active supplier comes first.
  const supplierId = chosen ?? suppliers.data?.suppliers[0]?.id;
  const supplier = useApi<SupplierAnswer>(
    supplierId ? `supplier?supplier_id=${supplierId}` : "supplier",
  );
  const { isRunning, run } = useAction(supplier.reload);
  const sync = (what: "rates" | "catalog") => () =>
    run(
      () => api("supplier/sync", { method: "POST", body: { what, supplier_id: supplierId } }),
      t("supplierPage.synced"),
    );
  return (
    <Panel
      title={supplier.data?.supplier?.name ?? t("orderPage.supplier")}
      actions={
        <>
          {suppliers.data && suppliers.data.suppliers.length > 1 && (
            <select
              aria-label={t("orderPage.supplier")}
              value={supplierId}
              onChange={(event) => setChosen(event.target.value)}
              className="rounded-md border bg-ui-bg-field px-2 py-1 text-sm"
            >
              {suppliers.data.suppliers.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
          <Button size="small" variant="secondary" disabled={isRunning} onClick={sync("rates")}>
            {t("supplierPage.syncRates")}
          </Button>
          <Button size="small" variant="secondary" disabled={isRunning} onClick={sync("catalog")}>
            {t("supplierPage.syncStock")}
          </Button>
          <FormDrawer
            button={t("supplierPage.map")}
            title={t("supplierPage.mapTitle")}
            fields={[
              { name: "sku", label: t("supplierPage.sku") },
              { name: "supplier_sku", label: t("supplierPage.supplierSku") },
              {
                name: "unit_cost",
                label: t("supplierPage.unitCost"),
                type: "number",
                min: 0,
                step: "any",
              },
              { name: "currency_code", label: t("common.currency"), value: "eur" },
              {
                name: "stock",
                label: t("supplierPage.stock"),
                type: "number",
                min: 0,
                required: false,
              },
            ]}
            onSubmit={(values) =>
              run(
                () =>
                  api("supplier/products", {
                    method: "POST",
                    body: {
                      supplier_id: supplierId,
                      products: [{ ...values, stock: values.stock ?? null }],
                    },
                  }),
                t("supplierPage.mapped"),
              )
            }
          />
          <FormDrawer
            button={t("supplierPage.import")}
            title={t("supplierPage.importTitle")}
            description={t("supplierPage.importText", { columns: COLUMNS })}
            fields={[{ name: "file", label: t("common.file"), type: "file" }]}
            onSubmit={(_values, form) =>
              run(async () => {
                const file = new FormData(form).get("file") as File;
                await api("supplier/products", {
                  method: "POST",
                  body: { supplier_id: supplierId, csv: await file.text() },
                });
              }, t("supplierPage.imported"))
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
              empty={t("supplierPage.noProducts")}
              columns={[
                { label: t("supplierPage.supplierSku"), cell: (row) => row.supplier_sku },
                {
                  label: t("supplierPage.unitCost"),
                  cell: (row) => money(row.unit_cost, row.currency_code),
                },
                {
                  label: t("supplierPage.stock"),
                  cell: (row) => row.stock_qty ?? t("supplierPage.noStock"),
                },
                { label: t("common.updated"), cell: (row) => dateTime(row.synced_at) },
              ]}
            />
            <DataTable
              rows={found?.shipping_methods ?? []}
              empty={t("supplierPage.noMethods")}
              columns={[
                { label: t("supplierPage.method"), cell: (row) => row.name },
                { label: t("supplierPage.code"), cell: (row) => row.supplier_code },
                {
                  label: t("supplierPage.offered"),
                  cell: (row) => (row.is_active ? t("common.yes") : t("common.no")),
                },
                { label: t("supplierPage.rates"), cell: (row) => row.rates.length },
                { label: t("common.updated"), cell: (row) => dateTime(row.rates[0]?.synced_at) },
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
  const { t } = useText();
  return (
    <div className="flex flex-col gap-3">
      <Text className="text-ui-fg-subtle">{t("supplierPage.intro")}</Text>
      <Orders />
      <Catalog />
    </div>
  );
}

export const config = defineRouteConfig({
  label: "menu.supplier",
  translationNs: "moduler",
  icon: BuildingStorefront,
});
