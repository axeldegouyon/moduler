import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226022845 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "audit_log" ("id" text not null, "actor_type" text check ("actor_type" in ('user', 'api-key', 'system')) not null, "actor_id" text null, "actor_email" text null, "action" text not null, "resource_id" text null, "changes" jsonb not null, "outcome" text check ("outcome" in ('DONE', 'REFUSED', 'FAILED')) not null, "occurred_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "audit_log_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_log_deleted_at" ON "audit_log" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_log_occurred_at" ON "audit_log" ("occurred_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_audit_log_actor_id_occurred_at" ON "audit_log" ("actor_id", "occurred_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "auth_log" ("id" text not null, "actor_type" text check ("actor_type" in ('user', 'customer', 'affiliate')) not null, "email" text null, "method" text check ("method" in ('PASSWORD', 'SECOND_FACTOR', 'EMAIL_LINK', 'PASSWORD_RESET', 'PASSWORD_CHANGE')) not null, "outcome" text check ("outcome" in ('SUCCEEDED', 'FAILED', 'DELAYED')) not null, "ip_address" text null, "device" text null, "occurred_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "auth_log_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_auth_log_deleted_at" ON "auth_log" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_auth_log_occurred_at" ON "auth_log" ("occurred_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_auth_log_email_occurred_at" ON "auth_log" ("email", "occurred_at") WHERE deleted_at IS NULL;`,
    );
    // Whoever reaches the database through the application can add to a log, never rewrite it.
    this.addSql(
      `create or replace function "moduler_refuse_update"() returns trigger language plpgsql as $$ begin raise exception 'Rows of % cannot be changed', tg_table_name; end $$;`,
    );
    for (const table of ["audit_log", "auth_log"]) {
      this.addSql(
        `create or replace trigger "${table}_append_only" before update on "${table}" for each row execute function "moduler_refuse_update"();`,
      );
    }
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "audit_log" cascade;`);

    this.addSql(`drop table if exists "auth_log" cascade;`);
  }
}
