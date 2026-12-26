import type { Context } from "@medusajs/framework/types";
import { InjectTransactionManager, MedusaContext, MedusaService } from "@medusajs/framework/utils";
import {
  type BaseConfig,
  changeSettings,
  defaultSettings,
  readSettings,
  type SettingValues,
  settingValues,
  type StoreSettings,
} from "@modulerjs/config";
import { lockKey, sql } from "../../lib/sql";
import { StoreSetting } from "./models";

/** How long a process trusts what it read, and so how late it follows a change made by another. */
const FRESH_MS = 5_000;

/** Serializes the changes. */
const LOCK = "store_setting";

/** A setting as the database holds it. */
export interface SettingRow {
  key: string;
  value: unknown;
  updated_by: string | null;
  updated_at: Date;
}

/** The settings an operator changes in the admin. */
export default class SettingsModuleService extends MedusaService({ StoreSetting }) {
  // Not `#` fields: Medusa's tests reach the service through a proxy, which cannot read them.
  private known: { settings: StoreSettings; text: string; readAt: number } | null = null;
  private reading: Promise<StoreSettings> | null = null;
  /** Counts the changes of this process, so that a reading older than one is not kept. */
  private changes = 0;

  /**
   * Get the settings. Every process follows a change within a few seconds.
   *
   * @returns The settings; the same object until one of them changes.
   */
  async current(): Promise<StoreSettings> {
    if (this.known && Date.now() - this.known.readAt < FRESH_MS) return this.known.settings;
    this.reading ??= this.refresh();
    return this.reading;
  }

  /** @returns The settings as they are now, for an answer that is kept somewhere else. */
  async latest(): Promise<StoreSettings> {
    this.forget();
    return this.current();
  }

  /**
   * Write the settings that have no row yet: all of them in a new store, and those a new version
   * adds. The others keep their value.
   *
   * @param base What the code and the server say about the store.
   * @param answers What the operator said when they opened the store, used instead of defaults.
   * @param sharedContext Medusa's transaction context.
   * @returns The settings that were written, and those whose value this version does not accept.
   * @throws {SettingsError} If an answer is refused; the message names it.
   */
  @InjectTransactionManager()
  async fill(
    base: BaseConfig,
    answers: SettingValues = {},
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ added: string[]; refused: string[] }> {
    await lockKey(sharedContext, LOCK);
    const rows = await this.rows(sharedContext);
    const values = settingValues(changeSettings(base, defaultSettings(), answers));
    const added = Object.keys(values).filter((key) => !rows.some((row) => row.key === key));
    await this.write(added, values, null, sharedContext);
    this.forget();
    return { added, refused: readSettings(valuesOf(rows)).refused };
  }

  /**
   * Change settings, all of them or none.
   *
   * @param base What the code and the server say about the store.
   * @param changes The new values, by path; null gives the default back.
   * @param operatorId Who changes them.
   * @returns The settings before and after.
   * @throws {SettingsError} If a value is refused; the message names each one.
   */
  async change(
    base: BaseConfig,
    changes: SettingValues,
    operatorId: string,
  ): Promise<{ before: StoreSettings; after: StoreSettings }> {
    const before = await this.apply(base, changes, operatorId);
    this.forget();
    return { before, after: await this.current() };
  }

  /** @returns Every row, by key. */
  @InjectTransactionManager()
  async rowsByKey(
    @MedusaContext() sharedContext: Context = {},
  ): Promise<ReadonlyMap<string, SettingRow>> {
    return new Map((await this.rows(sharedContext)).map((row) => [row.key, row]));
  }

  /** Save a change in one transaction. @returns The settings before it. */
  @InjectTransactionManager()
  protected async apply(
    base: BaseConfig,
    changes: SettingValues,
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<StoreSettings> {
    // Two operators who save at once are checked one after the other, each on the full result.
    await lockKey(sharedContext, LOCK);
    const { settings } = readSettings(valuesOf(await this.rows(sharedContext)));
    const values = settingValues(changeSettings(base, settings, changes));
    await this.write(Object.keys(changes), values, operatorId, sharedContext);
    return settings;
  }

  /** Drop what this process knows, once it changed something. */
  private forget(): void {
    this.changes += 1;
    this.known = null;
    this.reading = null;
  }

  /** Read the rows again. @returns The settings, the known object when nothing changed. */
  private async refresh(): Promise<StoreSettings> {
    const { changes, known } = this;
    try {
      const values = valuesOf([...(await this.rowsByKey()).values()]);
      const text = JSON.stringify(Object.entries(values).sort(([a], [b]) => (a < b ? -1 : 1)));
      const settings = known?.text === text ? known.settings : readSettings(values).settings;
      if (changes === this.changes) this.known = { settings, text, readAt: Date.now() };
      return settings;
    } finally {
      if (changes === this.changes) this.reading = null;
    }
  }

  /** @param sharedContext The running transaction. @returns The rows. */
  private rows(sharedContext: Context): Promise<SettingRow[]> {
    // Plain SQL here and below: the ORM does not keep a JSON value that is a text or a number.
    return sql<SettingRow[]>(
      sharedContext,
      "select key, value, updated_by, updated_at from store_setting where deleted_at is null",
    );
  }

  /**
   * Create or replace rows.
   *
   * @param keys The settings to write.
   * @param values Every value, by path.
   * @param operatorId Who changes them, or null.
   * @param sharedContext The running transaction.
   */
  private async write(
    keys: string[],
    values: SettingValues,
    operatorId: string | null,
    sharedContext: Context,
  ): Promise<void> {
    for (const key of keys) {
      const value = values[key] ?? null;
      await sql(
        sharedContext,
        `insert into store_setting (key, value, updated_by) values (?, ?::jsonb, ?)
         on conflict (key) do update set value = excluded.value, updated_by = excluded.updated_by,
           updated_at = now(), deleted_at = null`,
        [key, value === null ? null : JSON.stringify(value), operatorId],
      );
    }
  }
}

/** @param rows Rows. @returns Their values, by path. */
function valuesOf(rows: readonly SettingRow[]): Record<string, unknown> {
  return Object.fromEntries(rows.map(({ key, value }) => [key, value]));
}
