import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226024350 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "payment_dispute" drop constraint if exists "payment_dispute_provider_provider_ref_unique";`,
    );
    this.addSql(
      `create table if not exists "payment_dispute" ("id" text not null, "provider" text check ("provider" in ('STRIPE', 'PAYPAL')) not null, "provider_ref" text not null, "payment_id" text null, "order_id" text null, "amount" numeric not null, "currency_code" text not null, "reason" text not null, "status" text check ("status" in ('OPEN', 'UNDER_REVIEW', 'WON', 'LOST')) not null, "due_by" timestamptz null, "opened_at" timestamptz not null, "closed_at" timestamptz null, "reported_at" timestamptz not null, "closed_by" text null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "payment_dispute_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_payment_dispute_deleted_at" ON "payment_dispute" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_payment_dispute_provider_provider_ref_unique" ON "payment_dispute" ("provider", "provider_ref") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_payment_dispute_order_id" ON "payment_dispute" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_payment_dispute_status_due_by" ON "payment_dispute" ("status", "due_by") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "payment_dispute" cascade;`);
  }
}
