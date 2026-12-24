import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214926 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "ad_spend_day" drop constraint if exists "ad_spend_day_day_channel_unique";`,
    );
    this.addSql(
      `create table if not exists "ad_spend_day" ("id" text not null, "day" text not null, "channel" text check ("channel" in ('meta', 'google', 'tiktok', 'other')) not null, "amount" numeric not null, "currency_code" text not null, "source" text check ("source" in ('manual', 'csv', 'api')) not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "ad_spend_day_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_ad_spend_day_deleted_at" ON "ad_spend_day" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_ad_spend_day_day_channel_unique" ON "ad_spend_day" ("day", "channel") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "pnl_day_note" ("day" text not null, "cause" text not null, "updated_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "pnl_day_note_pkey" primary key ("day"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_pnl_day_note_deleted_at" ON "pnl_day_note" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "ad_spend_day" cascade;`);

    this.addSql(`drop table if exists "pnl_day_note" cascade;`);
  }
}
