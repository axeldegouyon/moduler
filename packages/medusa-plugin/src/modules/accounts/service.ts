import type { Context, InferTypeOf } from "@medusajs/framework/types";
import {
  InjectTransactionManager,
  MedusaContext,
  MedusaError,
  MedusaService,
} from "@medusajs/framework/utils";
import { lockKey, sql } from "../../lib/sql";
import { OperatorAccount, SignInThrottle } from "./models";

export type OperatorAccountRecord = InferTypeOf<typeof OperatorAccount>;
export type OperatorRole = OperatorAccountRecord["role"];

/** Serializes the changes, so that two owners cannot remove each other at once. */
const LOCK = "operator_account";

/** What operators may do, and the attempts that slow a sign-in down. */
export default class AccountsModuleService extends MedusaService({
  OperatorAccount,
  SignInThrottle,
}) {
  /**
   * Make some users owners when they have no role yet.
   *
   * @param users Medusa's users.
   * @param sharedContext Medusa's transaction context.
   * @returns How many became owners.
   */
  @InjectTransactionManager()
  async makeOwners(
    users: readonly { id: string; email: string }[],
    @MedusaContext() sharedContext: Context = {},
  ): Promise<number> {
    await lockKey(sharedContext, LOCK);
    const known = await this.listOperatorAccounts({}, { take: null as never }, sharedContext);
    const ids = new Set(known.map(({ user_id }) => user_id));
    const missing = users.filter(({ id }) => !ids.has(id));
    if (missing.length === 0) return 0;
    await this.createOperatorAccounts(
      missing.map(({ id, email }) => ({
        user_id: id,
        email: email.toLowerCase(),
        role: "OWNER" as const,
      })),
      sharedContext,
    );
    return missing.length;
  }

  /**
   * Give the role of an invitation to the user who accepted it.
   *
   * @param userId The new user.
   * @param email The email that was invited.
   * @param sharedContext Medusa's transaction context.
   * @returns The account, or null when nobody invited this email.
   */
  @InjectTransactionManager()
  async claim(
    userId: string,
    email: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<OperatorRole | null> {
    const [row] = await sql<{ role: OperatorRole }[]>(
      sharedContext,
      `update operator_account set user_id = ?, updated_at = now()
       where email = ? and user_id is null and deleted_at is null returning role`,
      [userId, email.toLowerCase()],
    );
    return row?.role ?? null;
  }

  /**
   * Change an account. The store always keeps an owner who can sign in.
   *
   * @param id The account.
   * @param changes The new values.
   * @param operatorId Who changes it.
   * @param sharedContext Medusa's transaction context.
   * @returns The account before.
   * @throws {MedusaError} If it would leave the store without an owner.
   */
  @InjectTransactionManager()
  async change(
    id: string,
    changes: { email?: string; role?: OperatorRole; phone?: string | null },
    operatorId: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<OperatorAccountRecord> {
    await lockKey(sharedContext, LOCK);
    const before = await this.retrieveOperatorAccount(id, {}, sharedContext);
    if (changes.role && changes.role !== "OWNER") await this.keepAnOwner(before, sharedContext);
    await this.updateOperatorAccounts({ id, ...changes, updated_by: operatorId }, sharedContext);
    return before as OperatorAccountRecord;
  }

  /**
   * Remove an account, which closes the admin to it at once.
   *
   * @param id The account.
   * @param sharedContext Medusa's transaction context.
   * @returns The account that was removed.
   * @throws {MedusaError} If it is the last owner.
   */
  @InjectTransactionManager()
  async remove(
    id: string,
    @MedusaContext() sharedContext: Context = {},
  ): Promise<OperatorAccountRecord> {
    await lockKey(sharedContext, LOCK);
    const account = await this.retrieveOperatorAccount(id, {}, sharedContext);
    await this.keepAnOwner(account, sharedContext);
    await this.deleteOperatorAccounts([id], sharedContext);
    return account as OperatorAccountRecord;
  }

  /**
   * Count an attempt before it is tried, so that attempts sent together are all counted.
   *
   * @param key What is attempted, and by whom.
   * @param rules How long to wait after some failures, and when they are forgotten.
   * @param now The current time.
   * @param sharedContext Medusa's transaction context.
   * @returns How many failures came before, and the seconds left to wait. An attempt that has to
   *   wait is not counted: insisting never makes the wait longer.
   */
  @InjectTransactionManager()
  async countAttempt(
    key: string,
    rules: { waitAfter: (failures: number) => number; forgetSeconds: number },
    now: Date = new Date(),
    @MedusaContext() sharedContext: Context = {},
  ): Promise<{ failures: number; waitSeconds: number }> {
    await lockKey(sharedContext, `sign_in_throttle:${key}`);
    const [row] = await sql<{ failures: number; last_attempt_at: Date }[]>(
      sharedContext,
      "select failures, last_attempt_at from sign_in_throttle where key = ?",
      [key],
    );
    const elapsed = row ? (now.getTime() - new Date(row.last_attempt_at).getTime()) / 1000 : 0;
    const wait = rules.waitAfter(row?.failures ?? 0);
    const failures = !row || elapsed > wait + rules.forgetSeconds ? 0 : row.failures;
    if (failures > 0 && elapsed < wait) {
      return { failures, waitSeconds: Math.ceil(wait - elapsed) };
    }
    await sql(
      sharedContext,
      `insert into sign_in_throttle (key, failures, last_attempt_at) values (?, ?, ?)
       on conflict (key) do update set failures = excluded.failures,
         last_attempt_at = excluded.last_attempt_at, updated_at = now(), deleted_at = null`,
      [key, failures + 1, now],
    );
    return { failures, waitSeconds: 0 };
  }

  /**
   * Take back an attempt that did not fail.
   *
   * @param key What was attempted, and by whom.
   * @param sharedContext Medusa's transaction context.
   */
  @InjectTransactionManager()
  async uncountAttempt(key: string, @MedusaContext() sharedContext: Context = {}): Promise<void> {
    await sql(
      sharedContext,
      "update sign_in_throttle set failures = greatest(failures - 1, 0) where key = ?",
      [key],
    );
  }

  /**
   * @param account An account that is about to lose its role.
   * @param sharedContext The running transaction.
   * @throws {MedusaError} If no other owner can sign in.
   */
  private async keepAnOwner(
    account: { id: string; role: string; user_id: string | null },
    sharedContext: Context,
  ): Promise<void> {
    if (account.role !== "OWNER" || !account.user_id) return;
    const [other] = await this.listOperatorAccounts(
      { role: "OWNER", id: { $ne: account.id }, user_id: { $ne: null } } as never,
      { take: 1 },
      sharedContext,
    );
    if (other) return;
    throw new MedusaError(
      MedusaError.Types.NOT_ALLOWED,
      "The store needs an owner: give this role to someone else first",
    );
  }
}
