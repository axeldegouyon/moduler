import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProduct, DetailWidgetProps } from "@medusajs/framework/types";
import { SeoPanel } from "../lib/seo";

/** What search engines show of a product. */
export default function ProductSeoWidget({ data }: DetailWidgetProps<AdminProduct>) {
  return <SeoPanel kind="products" id={data.id} />;
}

export const config = defineWidgetConfig({ zone: "product.details.side.after" });
