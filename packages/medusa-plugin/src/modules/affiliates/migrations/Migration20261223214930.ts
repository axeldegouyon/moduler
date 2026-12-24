import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214930 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "commission_entry" drop constraint if exists "commission_entry_order_id_refund_id_unique";`,
    );
    this.addSql(
      `alter table if exists "commission_entry" drop constraint if exists "commission_entry_order_id_unique";`,
    );
    this.addSql(
      `alter table if exists "affiliate_payout" drop constraint if exists "affiliate_payout_idempotency_key_unique";`,
    );
    this.addSql(
      `alter table if exists "affiliate" drop constraint if exists "affiliate_contact_email_unique";`,
    );
    this.addSql(
      `alter table if exists "affiliate" drop constraint if exists "affiliate_handle_unique";`,
    );
    this.addSql(
      `create table if not exists "affiliate" ("id" text not null, "handle" text not null, "display_name" text not null, "contact_email" text not null, "commission_rate" real not null, "status" text check ("status" in ('ACTIVE', 'PAUSED', 'CLOSED')) not null default 'ACTIVE', "payout_provider" text check ("payout_provider" in ('PAYPAL', 'STRIPE')) null, "payout_account" text null, "payout_ready_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "affiliate_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_affiliate_handle_unique" ON "affiliate" ("handle") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_affiliate_contact_email_unique" ON "affiliate" ("contact_email") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_deleted_at" ON "affiliate" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "affiliate_payout" ("id" text not null, "affiliate_id" text not null, "provider" text check ("provider" in ('MANUAL', 'PAYPAL', 'STRIPE')) not null, "amount" numeric not null, "currency_code" text not null, "status" text check ("status" in ('PENDING', 'APPROVED', 'SENT', 'PAID', 'FAILED')) not null default 'PENDING', "idempotency_key" text not null, "provider_ref" text null, "failure_reason" text null, "approved_by" text null, "approved_at" timestamptz null, "paid_at" timestamptz null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "affiliate_payout_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_payout_affiliate_id" ON "affiliate_payout" ("affiliate_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_affiliate_payout_idempotency_key_unique" ON "affiliate_payout" ("idempotency_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_payout_provider_ref" ON "affiliate_payout" ("provider_ref") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_payout_deleted_at" ON "affiliate_payout" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "affiliate_promotion" ("promotion_id" text not null, "affiliate_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "affiliate_promotion_pkey" primary key ("promotion_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_promotion_affiliate_id" ON "affiliate_promotion" ("affiliate_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_affiliate_promotion_deleted_at" ON "affiliate_promotion" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "cart_attribution" ("cart_id" text not null, "affiliate_id" text not null, "source" text check ("source" in ('CODE', 'LINK')) not null, "captured_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "cart_attribution_pkey" primary key ("cart_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_cart_attribution_deleted_at" ON "cart_attribution" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "commission_entry" ("id" text not null, "order_id" text not null, "affiliate_id" text not null, "refund_id" text null, "payout_id" text null, "base_amount" numeric not null, "rate" real not null, "amount" numeric not null, "currency_code" text not null, "status" text check ("status" in ('PENDING', 'APPROVED', 'VOIDED', 'PAID')) not null default 'PENDING', "approve_after" timestamptz null, "raw_base_amount" jsonb not null, "raw_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "commission_entry_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_commission_entry_affiliate_id" ON "commission_entry" ("affiliate_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_commission_entry_payout_id" ON "commission_entry" ("payout_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_commission_entry_deleted_at" ON "commission_entry" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_commission_entry_order_id_unique" ON "commission_entry" ("order_id") WHERE refund_id IS NULL AND deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_commission_entry_order_id_refund_id_unique" ON "commission_entry" ("order_id", "refund_id") WHERE refund_id IS NOT NULL AND deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_commission_entry_status_approve_after" ON "commission_entry" ("status", "approve_after") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "issued_coupon" ("promotion_id" text not null, "recipient_email" text not null, "reason" text not null, "expires_at" timestamptz not null, "redeemed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "issued_coupon_pkey" primary key ("promotion_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_issued_coupon_recipient_email" ON "issued_coupon" ("recipient_email") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_issued_coupon_deleted_at" ON "issued_coupon" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "order_attribution" ("order_id" text not null, "affiliate_id" text not null, "source" text check ("source" in ('CODE', 'LINK')) not null, "attributed_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "order_attribution_pkey" primary key ("order_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_order_attribution_affiliate_id" ON "order_attribution" ("affiliate_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_order_attribution_deleted_at" ON "order_attribution" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "affiliate_payout" add constraint "affiliate_payout_affiliate_id_foreign" foreign key ("affiliate_id") references "affiliate" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "affiliate_promotion" add constraint "affiliate_promotion_affiliate_id_foreign" foreign key ("affiliate_id") references "affiliate" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "commission_entry" add constraint "commission_entry_affiliate_id_foreign" foreign key ("affiliate_id") references "affiliate" ("id") on update cascade;`,
    );
    this.addSql(
      `alter table if exists "commission_entry" add constraint "commission_entry_payout_id_foreign" foreign key ("payout_id") references "affiliate_payout" ("id") on update cascade on delete set null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "affiliate_payout" drop constraint if exists "affiliate_payout_affiliate_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "affiliate_promotion" drop constraint if exists "affiliate_promotion_affiliate_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "commission_entry" drop constraint if exists "commission_entry_affiliate_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "commission_entry" drop constraint if exists "commission_entry_payout_id_foreign";`,
    );

    this.addSql(`drop table if exists "affiliate" cascade;`);

    this.addSql(`drop table if exists "affiliate_payout" cascade;`);

    this.addSql(`drop table if exists "affiliate_promotion" cascade;`);

    this.addSql(`drop table if exists "cart_attribution" cascade;`);

    this.addSql(`drop table if exists "commission_entry" cascade;`);

    this.addSql(`drop table if exists "issued_coupon" cascade;`);

    this.addSql(`drop table if exists "order_attribution" cascade;`);
  }
}
