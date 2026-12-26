// An incomplete `.env` fails here too: a deployment must not pass while no page can open.
import "@/lib/storefront";

/** Tells the container's health check and the uptime checks that the storefront answers. */
export const GET = () =>
  Response.json({ status: "ok" }, { headers: { "cache-control": "private, no-store" } });

export const dynamic = "force-dynamic";
