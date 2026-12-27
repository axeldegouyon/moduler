import { defineModule, z } from "@modulerjs/config";

/**
 * A simulated supplier, for development only. It accepts every SKU, and its orders move on by
 * themselves, in the memory of one process: a restart forgets them, and a separate worker does not
 * share them.
 */
export const supplierSandbox = defineModule({
  family: "supplier",
  name: "sandbox",
  title: "Sandbox",
  isSandbox: true,
  settings: z.strictObject({}),
});

export default supplierSandbox;
