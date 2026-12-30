// Does what the owners ask for in the admin, then stops. The service that setup.sh installs starts it:
// nobody has to. By hand, from the folder of the store: node infra/server/apply.mjs
// With --allow-unsigned, it takes packages that npm did not sign, from a registry of your own.
import { resolve } from "node:path";
import "../../cli/ready.js";

const { applyRequests } = await import("../../cli/src/server/apply.ts");
await applyRequests(resolve(import.meta.dirname, "../.."), {
  isUnsignedAllowed: process.argv.includes("--allow-unsigned"),
});
