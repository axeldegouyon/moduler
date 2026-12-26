import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226025222 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "media_text" drop constraint if exists "media_text_media_id_locale_unique";`,
    );
    this.addSql(
      `create table if not exists "media_file" ("id" text not null, "file_key" text not null, "url" text not null, "name" text not null, "width" integer not null, "height" integer not null, "size" integer not null, "uploaded_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "media_file_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_media_file_deleted_at" ON "media_file" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "media_text" ("id" text not null, "media_id" text not null, "locale" text not null, "alt" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "media_text_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_media_text_media_id" ON "media_text" ("media_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_media_text_deleted_at" ON "media_text" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_media_text_media_id_locale_unique" ON "media_text" ("media_id", "locale") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "media_text" add constraint "media_text_media_id_foreign" foreign key ("media_id") references "media_file" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "media_text" drop constraint if exists "media_text_media_id_foreign";`,
    );

    this.addSql(`drop table if exists "media_file" cascade;`);

    this.addSql(`drop table if exists "media_text" cascade;`);
  }
}
