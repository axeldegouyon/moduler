import { defineServer } from "@modulerjs/config";
import dittofeedMarketing from "./index.ts";
import { DittofeedMarketing } from "./marketing.ts";

export { createDittofeedClient, DittofeedClient, DittofeedError } from "./client.ts";
export { DittofeedMarketing } from "./marketing.ts";

export default defineServer(dittofeedMarketing, (context) => new DittofeedMarketing(context));
