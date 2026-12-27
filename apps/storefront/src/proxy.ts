import { storeProxy } from "@modulerjs/storefront/proxy";
import { BACKEND_URL, publishableKey } from "@/lib/backend";

/**
 * Sends an address without a language to the visitor's own and an old address to the new one, and
 * protects every page.
 */
export const proxy = storeProxy({
  isDevelopment: process.env.NODE_ENV === "development",
  backendUrl: BACKEND_URL,
  publishableKey,
  imageHosts: (process.env.IMAGE_HOSTS ?? "").split(",").filter(Boolean),
});

/** Everything has a language, except the API, the pictures, the themes and the files of the root. */
export const config = { matcher: ["/((?!api/|_next/|static/|theme/|images/|[^/]+\\.[^/]+$).*)"] };
