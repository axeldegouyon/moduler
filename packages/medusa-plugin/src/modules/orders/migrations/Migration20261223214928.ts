import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214928 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "withdrawal_statement_line" drop constraint if exists "withdrawal_statement_line_withdrawal_statement_id_order_line_item_id_unique";`,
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
      `alter table if exists "withdrawal_statement_line" add constraint "withdrawal_statement_line_withdrawal_statement_id_foreign" foreign key ("withdrawal_statement_id") references "withdrawal_statement" ("id") on update cascade on delete cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "withdrawal_statement_line" drop constraint if exists "withdrawal_statement_line_withdrawal_statement_id_foreign";`,
    );

    this.addSql(`drop table if exists "withdrawal_statement" cascade;`);

    this.addSql(`drop table if exists "withdrawal_statement_line" cascade;`);
  }
}
