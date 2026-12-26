import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226022846 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "operator_account" drop constraint if exists "operator_account_user_id_unique";`,
    );
    this.addSql(
      `alter table if exists "operator_account" drop constraint if exists "operator_account_email_unique";`,
    );
    this.addSql(
      `create table if not exists "operator_account" ("id" text not null, "email" text not null, "user_id" text null, "role" text check ("role" in ('OWNER', 'MANAGER', 'SUPPORT')) not null, "phone" text null, "updated_by" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "operator_account_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_operator_account_email_unique" ON "operator_account" ("email") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_operator_account_user_id_unique" ON "operator_account" ("user_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_operator_account_deleted_at" ON "operator_account" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "sign_in_throttle" ("key" text not null, "failures" integer not null, "last_attempt_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "sign_in_throttle_pkey" primary key ("key"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sign_in_throttle_deleted_at" ON "sign_in_throttle" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_sign_in_throttle_last_attempt_at" ON "sign_in_throttle" ("last_attempt_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "operator_account" cascade;`);

    this.addSql(`drop table if exists "sign_in_throttle" cascade;`);
  }
}
