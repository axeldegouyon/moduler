import type { StoreConfig } from "@moduler/config";
import { StoreApi } from "./data/api.js";
import { Backend } from "./data/backend.js";
import { Catalog } from "./data/catalog.js";
import { fileHandler } from "./data/files.js";
import { type PublicConfig, toPublicConfig } from "./data/public-config.js";
import { PageList } from "./pages/page-list.js";

export { StoreApi, type StoreApiOptions } from "./data/api.js";
export { Backend, BackendError, type BackendOptions } from "./data/backend.js";
export { Catalog, type ProductQuery } from "./data/catalog.js";
export { PageContent } from "./pages/page-content.js";
export { isGuide, type Page, PageList, REQUIRED_PAGES } from "./pages/page-list.js";
export { storeUrl } from "./data/public-config.js";
export * from "./seo/seo.js";

export interface Storefront {
  config: StoreConfig;
  publicConfig: PublicConfig;
  catalog: Catalog;
  pages: PageList;
  /** The handler of `/api/store/[...path]`, for GET, POST and DELETE. */
  handleApi: (request: Request) => Promise<Response>;
  /** The handler of `/static/[...path]`, for GET. */
  handleFile: (request: Request) => Promise<Response>;
}

/**
 * Connect a storefront to its backend and content.
 *
 * @param options The store config, where the backend is, the storefront's public key, the
 * content directory, and the secret the backend sends when the catalog changes.
 * @returns What the pages of the store read their data from.
 */
export function createStorefront(options: {
  config: StoreConfig;
  backendUrl: string;
  publishableKey: string | (() => string);
  contentDirectory: string;
  revalidateSecret?: string;
}): Storefront {
  const { config, backendUrl, publishableKey, contentDirectory, revalidateSecret } = options;
  const backend = new Backend({ url: backendUrl, publishableKey });
  const catalog = new Catalog(backend, config);
  const api = new StoreApi({ config, backend, catalog, revalidateSecret });
  return {
    config,
    publicConfig: toPublicConfig(config),
    catalog,
    pages: new PageList(contentDirectory, config.locales),
    handleApi: api.handle,
    handleFile: fileHandler(backendUrl),
  };
}
