import { buildRobots } from "@modulerjs/storefront/server";
import { store } from "@/lib/storefront";

// The address of the store is only known when the store runs.
export const dynamic = "force-dynamic";

/** What search engines may read. */
export default async function robots() {
  return buildRobots(await store.readConfig());
}
