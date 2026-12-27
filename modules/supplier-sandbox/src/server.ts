import { defineServer } from "@modulerjs/config";
import { SandboxSupplierAdapter } from "./adapter.ts";
import supplierSandbox from "./index.ts";

export * from "./adapter.ts";

export default defineServer(
  supplierSandbox,
  ({ config, signingSecret }) =>
    new SandboxSupplierAdapter({
      callbackSecret: signingSecret,
      countries: config.regions.flatMap((region) => region.countries),
    }),
);
