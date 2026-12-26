import type { MedusaContainer } from "@medusajs/framework/types";
import { MedusaError } from "@medusajs/framework/utils";
import {
  type BaseConfig,
  SETTINGS,
  type SettingDefinition,
  SettingsError,
  type SettingValues,
  settingValues,
  STRIPE_FLAGS,
} from "@modulerjs/config";
import type SettingsModuleService from "../../modules/settings/service";
import type { StorefrontCache } from "../store/storefront-cache";
import { nameStore } from "../store/store-setup";

/** A setting, as the admin shows it. */
export interface SettingView extends SettingDefinition {
  value: unknown;
  /** Why it cannot be turned on, or null. */
  locked: "NEEDS_STRIPE" | null;
  updated_at: Date | null;
}

interface Dependencies {
  container: MedusaContainer;
  store: SettingsModuleService;
  base: BaseConfig;
  storefrontCache: Pick<StorefrontCache, "expireSettings">;
  logger: { info(message: string): void };
}

/** Shows and changes the settings of the store. */
export class SettingsDesk {
  /** @param deps The services it relies on. */
  constructor(private readonly deps: Dependencies) {}

  /** @returns Every setting with its value, in the order the admin shows them. */
  async list(): Promise<SettingView[]> {
    const { store, base } = this.deps;
    const [settings, rows] = await Promise.all([store.current(), store.rowsByKey()]);
    const values = settingValues(settings);
    const locked = new Set(base.payments.stripe ? [] : STRIPE_FLAGS.map((flag) => `flags.${flag}`));
    return SETTINGS.map((setting) => ({
      ...setting,
      value: values[setting.key],
      locked: locked.has(setting.key) ? "NEEDS_STRIPE" : null,
      updated_at: rows.get(setting.key)?.updated_at ?? null,
    }));
  }

  /**
   * Change settings, all of them or none. The storefront shows them at once.
   *
   * @param changes The new values, by path; null gives the default back.
   * @param operatorId Who changes them.
   * @returns What changed, for the log.
   * @throws {MedusaError} If a value is refused; the message names each one.
   */
  async change(changes: SettingValues, operatorId: string): Promise<string[]> {
    const { container, store, base, storefrontCache, logger } = this.deps;
    let changed: string[];
    try {
      const { before, after } = await store.change(base, changes, operatorId);
      changed = describeChanges(Object.keys(changes), settingValues(before), settingValues(after));
      if (before.identity.name !== after.identity.name) {
        await nameStore(container, after.identity.name);
      }
    } catch (error) {
      if (!(error instanceof SettingsError)) throw error;
      throw new MedusaError(MedusaError.Types.INVALID_DATA, error.message);
    }
    // The names only: a value can be the address of a person.
    logger.info(`Settings changed by ${operatorId}: ${Object.keys(changes).join(", ")}`);
    await storefrontCache.expireSettings();
    return changed;
  }
}

/**
 * Write what changed. The settings about the company keep their value to themselves: it can be
 * the name or the address of a person.
 *
 * @param keys The settings.
 * @param before Every value before, by path.
 * @param after Every value after.
 * @returns One line per setting.
 */
function describeChanges(keys: string[], before: SettingValues, after: SettingValues): string[] {
  const text = (value: unknown) => JSON.stringify(value).slice(0, 80);
  return keys.map((key) =>
    key.startsWith("identity.") ? key : `${key}: ${text(before[key])} → ${text(after[key])}`,
  );
}
