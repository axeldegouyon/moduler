import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226025219 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "seo_text" drop constraint if exists "seo_text_kind_entity_id_locale_unique";`,
    );
    this.addSql(
      `create table if not exists "seo_text" ("id" text not null, "kind" text check ("kind" in ('PRODUCT', 'CATEGORY')) not null, "entity_id" text not null, "locale" text not null, "title" text null, "description" text null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "seo_text_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_seo_text_deleted_at" ON "seo_text" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_seo_text_kind_entity_id_locale_unique" ON "seo_text" ("kind", "entity_id", "locale") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "seo_text" cascade;`);
  }
}
