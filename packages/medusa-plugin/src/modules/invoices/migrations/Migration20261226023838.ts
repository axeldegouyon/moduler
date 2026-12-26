import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226023838 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "invoice_vat_line" drop constraint if exists "invoice_vat_line_invoice_id_rate_unique";`,
    );
    this.addSql(
      `alter table if exists "invoice_series" drop constraint if exists "invoice_series_type_year_unique";`,
    );
    this.addSql(
      `alter table if exists "invoice" drop constraint if exists "invoice_source_unique";`,
    );
    this.addSql(
      `alter table if exists "invoice" drop constraint if exists "invoice_number_unique";`,
    );
    this.addSql(
      `alter table if exists "invoice" drop constraint if exists "invoice_type_year_sequence_unique";`,
    );
    this.addSql(
      `create table if not exists "invoice" ("id" text not null, "type" text check ("type" in ('INVOICE', 'CREDIT_NOTE')) not null, "year" integer not null, "sequence" integer not null, "number" text not null, "issued_on" text not null, "order_id" text not null, "source" text not null, "reason" text check ("reason" in ('ORDER', 'REFUND', 'CANCELLATION', 'CORRECTION')) not null, "corrected_id" text null, "currency_code" text not null, "country_code" text not null, "total" numeric not null, "content" jsonb not null, "issued_by" text null, "raw_total" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "invoice_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_deleted_at" ON "invoice" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_type_year_sequence_unique" ON "invoice" ("type", "year", "sequence") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_number_unique" ON "invoice" ("number") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_source_unique" ON "invoice" ("source") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_order_id" ON "invoice" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_issued_on" ON "invoice" ("issued_on") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "invoice_series" ("id" text not null, "type" text check ("type" in ('INVOICE', 'CREDIT_NOTE')) not null, "year" integer not null, "last_sequence" integer not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "invoice_series_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_series_deleted_at" ON "invoice_series" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_series_type_year_unique" ON "invoice_series" ("type", "year") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "invoice_vat_line" ("id" text not null, "invoice_id" text not null, "rate" real not null, "net_amount" numeric not null, "vat_amount" numeric not null, "raw_net_amount" jsonb not null, "raw_vat_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "invoice_vat_line_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_vat_line_invoice_id" ON "invoice_vat_line" ("invoice_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_invoice_vat_line_deleted_at" ON "invoice_vat_line" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_invoice_vat_line_invoice_id_rate_unique" ON "invoice_vat_line" ("invoice_id", "rate") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "invoice_vat_line" add constraint "invoice_vat_line_invoice_id_foreign" foreign key ("invoice_id") references "invoice" ("id") on update cascade on delete cascade;`,
    );
    // The law asks that an issued document never changes; a credit note corrects it.
    this.addSql(
      `create or replace function "moduler_refuse_update"() returns trigger language plpgsql as $$ begin raise exception 'Rows of % cannot be changed', tg_table_name; end $$;`,
    );
    for (const table of ["invoice", "invoice_vat_line"]) {
      this.addSql(
        `create or replace trigger "${table}_append_only" before update on "${table}" for each row execute function "moduler_refuse_update"();`,
      );
    }
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "invoice_vat_line" drop constraint if exists "invoice_vat_line_invoice_id_foreign";`,
    );

    this.addSql(`drop table if exists "invoice" cascade;`);

    this.addSql(`drop table if exists "invoice_series" cascade;`);

    this.addSql(`drop table if exists "invoice_vat_line" cascade;`);
  }
}
