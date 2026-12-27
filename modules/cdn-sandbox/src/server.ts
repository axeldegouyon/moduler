import {
  type ContextOf,
  defineServer,
  CdnError,
  type ContentDeliveryNetwork,
  type OutdatedPages,
} from "@modulerjs/config";
import { SandboxLog } from "@modulerjs/config/sandbox";
import cdnSandbox from "./index.ts";

/** Writes each purge in `cdn.jsonl`. */
export class SandboxCdn implements ContentDeliveryNetwork {
  readonly purges: (OutdatedPages | "all")[] = [];
  /** Makes the next purges fail, to see the store try again. */
  failure: CdnError | null = null;
  readonly #log: SandboxLog;

  /** @param context Where the files go. */
  constructor({ settings }: Pick<ContextOf<typeof cdnSandbox>, "settings">) {
    this.#log = new SandboxLog(settings.folder, "cdn");
  }

  /** @inheritdoc */
  async purge(pages: OutdatedPages | "all"): Promise<void> {
    if (this.failure) throw this.failure;
    await this.#log.write({ purge: pages });
    this.purges.push(pages);
  }
}

export default defineServer(cdnSandbox, (context) => new SandboxCdn(context));
