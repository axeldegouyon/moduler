import { storeProxy } from "@moduler/storefront/proxy";
import { BACKEND_URL, publishableKey } from "@/lib/backend";

/**
 * Finds the page of an address, sends a visitor to the one in their language, and protects every
 * page.
 */
export const proxy = storeProxy({
  isDevelopment: process.env.NODE_ENV === "development",
  backendUrl: BACKEND_URL,
  publishableKey,
  imageHosts: (process.env.IMAGE_HOSTS ?? "").split(",").filter(Boolean),
});

/** Everything is a page, except the API, the pictures, the themes and the files of the root. */
export const config = { matcher: ["/((?!api/|_next/|static/|theme/|images/|[^/]+\\.[^/]+$).*)"] };
