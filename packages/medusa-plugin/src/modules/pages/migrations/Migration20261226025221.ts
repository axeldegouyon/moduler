import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226025221 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "page_text" drop constraint if exists "page_text_page_id_locale_unique";`,
    );
    this.addSql(
      `alter table if exists "page_text" drop constraint if exists "page_text_locale_path_unique";`,
    );
    this.addSql(
      `alter table if exists "page_media" drop constraint if exists "page_media_page_id_media_id_unique";`,
    );
    this.addSql(`alter table if exists "page" drop constraint if exists "page_role_unique";`);
    this.addSql(
      `create table if not exists "page" ("id" text not null, "type" text check ("type" in ('PAGE', 'LEGAL', 'BLOG')) not null, "status" text check ("status" in ('DRAFT', 'PUBLISHED')) not null default 'DRAFT', "role" text null, "tags" text[] not null, "hero_media_id" text null, "published_at" timestamptz null, "created_by" text not null, "updated_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "page_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_deleted_at" ON "page" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_page_role_unique" ON "page" ("role") WHERE role is not null AND deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "page_media" ("id" text not null, "page_id" text not null, "media_id" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "page_media_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_media_page_id" ON "page_media" ("page_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_media_deleted_at" ON "page_media" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_page_media_page_id_media_id_unique" ON "page_media" ("page_id", "media_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_media_media_id" ON "page_media" ("media_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "page_text" ("id" text not null, "page_id" text not null, "locale" text not null, "path" text not null, "title" text not null, "description" text not null, "content" text not null, "seo_title" text null, "seo_description" text null, "version" integer not null default 1, "written_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "page_text_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_text_page_id" ON "page_text" ("page_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_page_text_deleted_at" ON "page_text" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_page_text_locale_path_unique" ON "page_text" ("locale", "path") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_page_text_page_id_locale_unique" ON "page_text" ("page_id", "locale") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "page_media" add constraint "page_media_page_id_foreign" foreign key ("page_id") references "page" ("id") on update cascade on delete cascade;`,
    );

    this.addSql(
      `alter table if exists "page_text" add constraint "page_text_page_id_foreign" foreign key ("page_id") references "page" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "page_media" drop constraint if exists "page_media_page_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "page_text" drop constraint if exists "page_text_page_id_foreign";`,
    );

    this.addSql(`drop table if exists "page" cascade;`);

    this.addSql(`drop table if exists "page_media" cascade;`);

    this.addSql(`drop table if exists "page_text" cascade;`);
  }
}
