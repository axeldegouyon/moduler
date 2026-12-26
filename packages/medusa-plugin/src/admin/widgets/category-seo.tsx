import { defineWidgetConfig } from "@medusajs/admin-sdk";
import type { AdminProductCategory, DetailWidgetProps } from "@medusajs/framework/types";
import { SeoPanel } from "../lib/seo";

/** What search engines show of a category. */
export default function CategorySeoWidget({ data }: DetailWidgetProps<AdminProductCategory>) {
  return <SeoPanel kind="categories" id={data.id} />;
}

export const config = defineWidgetConfig({ zone: "product_category.details.side.after" });
