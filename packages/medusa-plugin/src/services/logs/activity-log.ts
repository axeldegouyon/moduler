import type { InferTypeOf } from "@medusajs/framework/types";
import type { AuditLog, AuthLog } from "../../modules/logs/models";
import type LogsModuleService from "../../modules/logs/service";

type AuditRow = InferTypeOf<typeof AuditLog>;
type AuthRow = InferTypeOf<typeof AuthLog>;

export type AuditEntry = Pick<AuditRow, "actor_type" | "actor_id" | "action" | "outcome"> & {
  actor_email?: string | null;
  resource_id?: string | null;
  changes?: string[];
};
export type AuthEntry = Pick<AuthRow, "actor_type" | "method" | "outcome"> & {
  email?: string;
  ip?: string;
  device?: string;
};

/** What the admin asks of a log. */
export interface LogSearch {
  /** A part of an email, an action or an address. */
  text?: string;
  outcome?: string;
  from?: Date;
  /** Excluded. */
  to?: Date;
  limit: number;
  offset: number;
}

interface Logger {
  error(message: string, context?: object): void;
}

const MAX_EMAIL = 254;
const MAX_DEVICE = 300;

/** Remembers what operators change and who signs in. */
export class ActivityLog {
  /** @param store Holds the logs. @param logger Tells when an entry could not be kept. */
  constructor(
    private readonly store: LogsModuleService,
    private readonly logger: Logger,
  ) {}

  /**
   * Record a change. It has already happened, so a log that cannot be written does not undo it.
   *
   * @param entry Who changed what.
   */
  async recordChange(entry: AuditEntry): Promise<void> {
    await this.keep(`${entry.action} by ${entry.actor_id}`, () =>
      this.store.createAuditLogs({
        ...entry,
        changes: (entry.changes ?? []) as never,
        occurred_at: new Date(),
      }),
    );
  }

  /**
   * Record a sign-in, or an attempt.
   *
   * @param entry Who signed in, how, and from where.
   */
  async recordSignIn({ email, ip, device, ...entry }: AuthEntry): Promise<void> {
    // People paste their password in the wrong field: only what looks like an email is kept.
    const address = email?.trim().toLowerCase();
    const isEmail = address !== undefined && /^[^\s@]+@[^\s@]+$/.test(address);
    await this.keep(`${entry.method} ${entry.outcome}`, () =>
      this.store.createAuthLogs({
        ...entry,
        email: isEmail ? address.slice(0, MAX_EMAIL) : null,
        ip_address: ip ?? null,
        device: device?.slice(0, MAX_DEVICE) ?? null,
        occurred_at: new Date(),
      }),
    );
  }

  /** @param search What to find. @returns The changes, newest first, and how many there are. */
  async findChanges(search: LogSearch): Promise<{ rows: AuditRow[]; count: number }> {
    const [rows, count] = await this.store.listAndCountAuditLogs(filtersOf(search) as never, {
      ...pageOf(search),
    });
    return { rows: rows as AuditRow[], count };
  }

  /** @param search What to find. @returns The sign-ins, newest first, and how many there are. */
  async findSignIns(search: LogSearch): Promise<{ rows: AuthRow[]; count: number }> {
    const [rows, count] = await this.store.listAndCountAuthLogs(filtersOf(search) as never, {
      ...pageOf(search),
    });
    return { rows: rows as AuthRow[], count };
  }

  /**
   * Delete the entries whose period has ended.
   *
   * @param before Changes and sign-ins older than these dates are deleted.
   */
  async purge(before: { audit: Date; auth: Date }): Promise<void> {
    await this.store.deleteAuditLogs({ occurred_at: { $lt: before.audit } } as never);
    await this.store.deleteAuthLogs({ occurred_at: { $lt: before.auth } } as never);
  }

  /** @param what The entry, for the logger. @param write Writes it. */
  private async keep(what: string, write: () => Promise<unknown>): Promise<void> {
    try {
      await write();
    } catch (error) {
      this.logger.error(`The activity log missed: ${what}`, { cause: (error as Error).message });
    }
  }
}

/** @param search What to find. @returns Filters for Medusa's list methods. */
function filtersOf({ text, outcome, from, to }: LogSearch): Record<string, unknown> {
  return {
    ...(text && { q: text }),
    ...(outcome && { outcome }),
    ...((from || to) && { occurred_at: { ...(from && { $gte: from }), ...(to && { $lt: to }) } }),
  };
}

/** @param search What to find. @returns The page to read. */
function pageOf({ limit, offset }: LogSearch) {
  return { take: limit, skip: offset, order: { occurred_at: "DESC" as const } };
}
