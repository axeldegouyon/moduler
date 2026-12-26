import type { SubscriberArgs, SubscriberConfig } from "@medusajs/framework";
import { getRuntime } from "../runtime";

/** Remember where products and categories were, and forget those that are gone. */
export default async function onAddressChanged({
  event,
  container,
}: SubscriberArgs<{ id: string }>): Promise<void> {
  const { addressBook, redirectStore, seoStore } = await getRuntime(container);
  const [entity, change] = event.name.split(".");
  const kind = entity === "product" ? "PRODUCT" : "CATEGORY";
  if (change !== "deleted") return addressBook.record(kind, [event.data.id]);
  await redirectStore.forget(kind, [event.data.id]);
  await seoStore.forget(kind, [event.data.id]);
}

export const config: SubscriberConfig = {
  event: ["product", "product-category"].flatMap((entity) =>
    ["created", "updated", "deleted"].map((change) => `${entity}.${change}`),
  ),
};
