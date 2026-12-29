import { root } from "./env.ts";
import { main } from "@moduler/core";
import { reportError } from "./error-tracker.ts";

// The folders of `local/modules/` and `local/themes/`: the admin turns them on and sets their
// accounts. `main` says what each program does.
await main(process.argv[2], { root, onError: reportError });
