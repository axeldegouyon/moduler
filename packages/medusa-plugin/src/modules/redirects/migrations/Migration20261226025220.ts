import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226025220 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "path_record" drop constraint if exists "path_record_kind_locale_path_unique";`,
    );
    this.addSql(
      `create table if not exists "path_record" ("id" text not null, "kind" text check ("kind" in ('PRODUCT', 'CATEGORY', 'PAGE')) not null, "entity_id" text not null, "locale" text not null default '', "path" text not null, "is_current" boolean not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "path_record_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_path_record_deleted_at" ON "path_record" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_path_record_kind_locale_path_unique" ON "path_record" ("kind", "locale", "path") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_path_record_kind_entity_id" ON "path_record" ("kind", "entity_id") WHERE deleted_at IS NULL;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop table if exists "path_record" cascade;`);
  }
}
