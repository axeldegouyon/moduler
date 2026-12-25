import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261224165329 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `create table if not exists "unrouted_order" ("order_id" text not null, "attempts" integer not null default 0, "next_attempt_at" timestamptz not null, "last_error" text null, "alerted_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "unrouted_order_pkey" primary key ("order_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_unrouted_order_next_attempt_at" ON "unrouted_order" ("next_attempt_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_unrouted_order_deleted_at" ON "unrouted_order" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "supplier_order" add column if not exists "alerted_at" timestamptz null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "unrouted_order" cascade;`);

    this.addSql(`alter table if exists "supplier_order" drop column if exists "alerted_at";`);
  }
}
