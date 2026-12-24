import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214927 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "product_safety_info" drop constraint if exists "product_safety_info_product_id_unique";`,
    );
    this.addSql(
      `create table if not exists "approved_claim" ("id" text not null, "product_id" text not null, "locale" text not null, "claim_text" text not null, "evidence_ref" text null, "approved_by" text null, "approved_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "approved_claim_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_approved_claim_product_id" ON "approved_claim" ("product_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_approved_claim_deleted_at" ON "approved_claim" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "product_safety_info" ("id" text not null, "product_id" text not null, "manufacturer_name" text not null, "manufacturer_address" text not null, "manufacturer_country" text not null, "responsible_person_name" text null, "responsible_person_address" text null, "product_identifier" text not null, "warnings" jsonb not null, "verified_by" text not null, "verified_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "product_safety_info_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_product_safety_info_product_id_unique" ON "product_safety_info" ("product_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_product_safety_info_deleted_at" ON "product_safety_info" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "approved_claim" cascade;`);

    this.addSql(`drop table if exists "product_safety_info" cascade;`);
  }
}
