import { store } from "@/lib/storefront";

/**
 * Tells the health check of the container and the uptime checks that the storefront can show pages:
 * it has read the config of the store once. A backend that restarts later changes nothing.
 */
export async function GET(): Promise<Response> {
  const isReady = await store.readConfig().then(
    () => true,
    () => false,
  );
  return Response.json(
    { status: isReady ? "ok" : "starting" },
    { status: isReady ? 200 : 503, headers: { "cache-control": "private, no-store" } },
  );
}

export const dynamic = "force-dynamic";
