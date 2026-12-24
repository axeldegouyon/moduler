import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214928 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "withdrawal_statement_line" drop constraint if exists "withdrawal_statement_line_withdrawal_statement_id_order_line_item_id_unique";`,
    );
    this.addSql(
      `alter table if exists "subscription_renewal" drop constraint if exists "subscription_renewal_subscription_id_renewal_on_unique";`,
    );
    this.addSql(
      `alter table if exists "subscription_renewal" drop constraint if exists "subscription_renewal_order_id_unique";`,
    );
    this.addSql(
      `create table if not exists "subscription" ("id" text not null, "customer_id" text not null, "variant_id" text not null, "shipping_method_id" text not null, "shipping_address_id" text not null, "payment_method_ref" text not null, "quantity" integer not null, "interval_days" integer not null, "next_renewal_on" text not null, "amount" numeric not null, "currency_code" text not null, "status" text check ("status" in ('ACTIVE', 'PAUSED', 'CANCELLED')) not null default 'ACTIVE', "mandate_text" text not null, "mandate_version" text not null, "mandate_at" timestamptz not null, "cancelled_at" timestamptz null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "subscription_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_subscription_customer_id" ON "subscription" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_subscription_deleted_at" ON "subscription" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_subscription_status_next_renewal_on" ON "subscription" ("status", "next_renewal_on") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "subscription_renewal" ("id" text not null, "subscription_id" text not null, "renewal_on" text not null, "order_id" text null, "status" text check ("status" in ('PENDING', 'PAID', 'SKIPPED', 'POSTPONED', 'FAILED')) not null default 'PENDING', "amount" numeric not null, "currency_code" text not null, "notified_at" timestamptz null, "attempts" integer not null default 0, "next_attempt_at" timestamptz null, "last_error" text null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "subscription_renewal_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_subscription_renewal_subscription_id" ON "subscription_renewal" ("subscription_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_subscription_renewal_order_id_unique" ON "subscription_renewal" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_subscription_renewal_deleted_at" ON "subscription_renewal" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_subscription_renewal_subscription_id_renewal_on_unique" ON "subscription_renewal" ("subscription_id", "renewal_on") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "withdrawal_statement" ("id" text not null, "order_id" text not null, "customer_name" text not null, "confirmation_email" text not null, "submitted_at" timestamptz not null, "acknowledged_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "withdrawal_statement_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_withdrawal_statement_order_id" ON "withdrawal_statement" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_withdrawal_statement_deleted_at" ON "withdrawal_statement" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "withdrawal_statement_line" ("id" text not null, "withdrawal_statement_id" text not null, "order_line_item_id" text not null, "quantity" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "withdrawal_statement_line_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_withdrawal_statement_line_withdrawal_statement_id" ON "withdrawal_statement_line" ("withdrawal_statement_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_withdrawal_statement_line_deleted_at" ON "withdrawal_statement_line" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_withdrawal_statement_line_withdrawal_statement_id_order_line_item_id_unique" ON "withdrawal_statement_line" ("withdrawal_statement_id", "order_line_item_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "subscription_renewal" add constraint "subscription_renewal_subscription_id_foreign" foreign key ("subscription_id") references "subscription" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "withdrawal_statement_line" add constraint "withdrawal_statement_line_withdrawal_statement_id_foreign" foreign key ("withdrawal_statement_id") references "withdrawal_statement" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "subscription_renewal" drop constraint if exists "subscription_renewal_subscription_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "withdrawal_statement_line" drop constraint if exists "withdrawal_statement_line_withdrawal_statement_id_foreign";`,
    );

    this.addSql(`drop table if exists "subscription" cascade;`);

    this.addSql(`drop table if exists "subscription_renewal" cascade;`);

    this.addSql(`drop table if exists "withdrawal_statement" cascade;`);

    this.addSql(`drop table if exists "withdrawal_statement_line" cascade;`);
  }
}
