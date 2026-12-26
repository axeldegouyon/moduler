import {
  type BaseConfig,
  type PublicSettings,
  type StorefrontConfig,
  withSettings,
} from "@modulerjs/config";
import { type Backend, SETTINGS_TAG } from "./backend.js";

/**
 * The store config with the settings that the operators change in the admin. The backend holds
 * them, and tells the storefront when one of them changes.
 */
export class LiveConfig {
  /**
   * @param base What the code and the server say about the store: it never waits for the backend.
   * @param backend The backend.
   */
  constructor(
    readonly base: BaseConfig,
    private readonly backend: Pick<Backend, "call">,
  ) {}

  /**
   * Read the config.
   *
   * @returns The config with the settings of now.
   * @throws {BackendError} If the backend has never answered.
   */
  readonly read = async (): Promise<StorefrontConfig> => {
    const settings = await this.backend.call<PublicSettings>("/store/moduler/settings", {
      cacheTag: SETTINGS_TAG,
    });
    return withSettings(this.base, settings);
  };
}
