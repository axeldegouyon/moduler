import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223222401 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "price_day" drop constraint if exists "price_day_variant_id_currency_code_day_unique";`,
    );
    this.addSql(
      `create table if not exists "price_day" ("id" text not null, "variant_id" text not null, "currency_code" text not null, "day" text not null, "amount" numeric not null, "on_sale" boolean not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "price_day_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_price_day_deleted_at" ON "price_day" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_price_day_variant_id_currency_code_day_unique" ON "price_day" ("variant_id", "currency_code", "day") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "price_day" cascade;`);
  }
}
