import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214925 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "review_photo" drop constraint if exists "review_photo_review_id_position_unique";`,
    );
    this.addSql(
      `alter table if exists "review_invite" drop constraint if exists "review_invite_token_hash_unique";`,
    );
    this.addSql(
      `alter table if exists "review_invite" drop constraint if exists "review_invite_order_id_unique";`,
    );
    this.addSql(
      `alter table if exists "review" drop constraint if exists "review_order_line_item_id_unique";`,
    );
    this.addSql(
      `create table if not exists "review" ("id" text not null, "order_line_item_id" text not null, "product_id" text not null, "rating" integer not null, "title" text null, "body" text not null, "display_name" text not null, "locale" text not null, "publish_consent" boolean not null, "status" text check ("status" in ('PENDING', 'PUBLISHED', 'REJECTED')) not null default 'PENDING', "moderated_by" text null, "moderated_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "review_pkey" primary key ("id"), constraint review_rating_range check (rating between 1 and 5));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_review_order_line_item_id_unique" ON "review" ("order_line_item_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_review_deleted_at" ON "review" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_review_product_id_status" ON "review" ("product_id", "status") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "review_invite" ("id" text not null, "order_id" text not null, "token_hash" text not null, "expires_at" timestamptz not null, "used_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "review_invite_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_review_invite_order_id_unique" ON "review_invite" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_review_invite_token_hash_unique" ON "review_invite" ("token_hash") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_review_invite_deleted_at" ON "review_invite" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "review_photo" ("id" text not null, "review_id" text not null, "file_key" text not null, "url" text not null, "position" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "review_photo_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_review_photo_review_id" ON "review_photo" ("review_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_review_photo_deleted_at" ON "review_photo" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_review_photo_review_id_position_unique" ON "review_photo" ("review_id", "position") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "review_photo" add constraint "review_photo_review_id_foreign" foreign key ("review_id") references "review" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "review_photo" drop constraint if exists "review_photo_review_id_foreign";`,
    );

    this.addSql(`drop table if exists "review" cascade;`);

    this.addSql(`drop table if exists "review_invite" cascade;`);

    this.addSql(`drop table if exists "review_photo" cascade;`);
  }
}
