import { buildRobots } from "@modulerjs/storefront-kit/server";
import { store } from "@/lib/storefront";

// The address of the store is only known when the store runs.
export const dynamic = "force-dynamic";

/** What search engines may read. */
export default function robots() {
  return buildRobots(store.base);
}
