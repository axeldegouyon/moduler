import type { BaseConfig, StorefrontConfig } from "@modulerjs/config";
import { StoreApi } from "./data/api.js";
import { Backend } from "./data/backend.js";
import { Catalog } from "./data/catalog.js";
import { fileHandler } from "./data/files.js";
import { LiveConfig } from "./data/live-config.js";
import { type PublicConfig, toPublicConfig } from "./data/public-config.js";
import { PageList } from "./pages/page-list.js";

export { StoreApi, type StoreApiOptions } from "./data/api.js";
export { Backend, BackendError, type BackendOptions } from "./data/backend.js";
export { Catalog, type ProductQuery } from "./data/catalog.js";
export { PageContent } from "./pages/page-content.js";
export { isGuide, type Page, PageList, REQUIRED_PAGES } from "./pages/page-list.js";
export { storeUrl } from "@modulerjs/config";
export * from "./seo/seo.js";

export interface Storefront {
  /** The languages, the regions, the domain: what is known without the backend. */
  base: BaseConfig;
  /** Reads the config with the settings of now. */
  readConfig: () => Promise<StorefrontConfig>;
  /** Reads the part of the config that the browser may have. */
  readPublicConfig: () => Promise<PublicConfig>;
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
 * content directory, and the secret the backend sends when the catalog or a setting changes.
 * @returns What the pages of the store read their data from.
 */
export function createStorefront(options: {
  config: BaseConfig;
  backendUrl: string;
  publishableKey: string | (() => string);
  contentDirectory: string;
  revalidateSecret?: string;
}): Storefront {
  const { config: base, backendUrl, publishableKey, contentDirectory, revalidateSecret } = options;
  const backend = new Backend({ url: backendUrl, publishableKey });
  const config = new LiveConfig(base, backend);
  const catalog = new Catalog(backend, config);
  const api = new StoreApi({ config, backend, catalog, revalidateSecret });
  return {
    base,
    readConfig: config.read,
    readPublicConfig: async () => toPublicConfig(await config.read()),
    catalog,
    pages: new PageList(contentDirectory, base.locales),
    handleApi: api.handle,
    handleFile: fileHandler(backendUrl),
  };
}
