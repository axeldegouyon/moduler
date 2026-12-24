import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214924 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "shipping_rate" drop constraint if exists "shipping_rate_shipping_method_id_country_code_weight_from_g_unique";`,
    );
    this.addSql(
      `alter table if exists "order_stage_event" drop constraint if exists "order_stage_event_supplier_order_id_stage_unique";`,
    );
    this.addSql(
      `alter table if exists "shipment" drop constraint if exists "shipment_supplier_order_id_tracking_number_unique";`,
    );
    this.addSql(
      `alter table if exists "supplier_order_line" drop constraint if exists "supplier_order_line_supplier_order_id_order_line_item_id_supplier_product_id_unique";`,
    );
    this.addSql(
      `alter table if exists "supplier_order" drop constraint if exists "supplier_order_idempotency_key_unique";`,
    );
    this.addSql(
      `alter table if exists "supplier_shipping_method" drop constraint if exists "supplier_shipping_method_supplier_id_supplier_code_unique";`,
    );
    this.addSql(
      `alter table if exists "supplier_product" drop constraint if exists "supplier_product_supplier_id_variant_id_unique";`,
    );
    this.addSql(
      `alter table if exists "supplier" drop constraint if exists "supplier_adapter_key_unique";`,
    );
    this.addSql(
      `create table if not exists "supplier" ("id" text not null, "name" text not null, "adapter_key" text not null, "ship_from_country" text not null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_adapter_key_unique" ON "supplier" ("adapter_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_deleted_at" ON "supplier" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "supplier_product" ("id" text not null, "supplier_id" text not null, "variant_id" text not null, "supplier_sku" text not null, "unit_cost" numeric not null, "currency_code" text not null, "stock_qty" integer null, "synced_at" timestamptz null, "raw_unit_cost" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_product_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_product_supplier_id" ON "supplier_product" ("supplier_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_product_deleted_at" ON "supplier_product" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_product_supplier_id_variant_id_unique" ON "supplier_product" ("supplier_id", "variant_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "supplier_shipping_method" ("id" text not null, "supplier_id" text not null, "supplier_code" text not null, "name" text not null, "is_active" boolean not null default true, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_shipping_method_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_shipping_method_supplier_id" ON "supplier_shipping_method" ("supplier_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_shipping_method_deleted_at" ON "supplier_shipping_method" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_shipping_method_supplier_id_supplier_code_unique" ON "supplier_shipping_method" ("supplier_id", "supplier_code") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "supplier_order" ("id" text not null, "order_id" text not null, "shipping_method_id" text not null, "handoff_status" text check ("handoff_status" in ('PENDING', 'SUBMITTED', 'IN_MANUAL_QUEUE', 'CANCELLED')) not null default 'PENDING', "stage" text check ("stage" in ('RECEIVED', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELLED')) null, "supplier_status" text null, "on_hold" boolean not null default false, "hold_reason" text null, "shipping_cost" numeric not null, "currency_code" text not null, "estimated_delivery_from" text not null, "estimated_delivery_to" text not null, "planned_delivery_at" timestamptz null, "idempotency_key" text not null, "supplier_ref" text null, "attempts" integer not null default 0, "last_error" text null, "submitted_at" timestamptz null, "raw_shipping_cost" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_order_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_order_id" ON "supplier_order" ("order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_shipping_method_id" ON "supplier_order" ("shipping_method_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_order_idempotency_key_unique" ON "supplier_order" ("idempotency_key") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_deleted_at" ON "supplier_order" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "supplier_order_line" ("id" text not null, "supplier_order_id" text not null, "supplier_product_id" text not null, "order_line_item_id" text not null, "quantity" integer not null, "unit_cost" numeric not null, "currency_code" text not null, "raw_unit_cost" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "supplier_order_line_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_line_supplier_order_id" ON "supplier_order_line" ("supplier_order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_line_supplier_product_id" ON "supplier_order_line" ("supplier_product_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_supplier_order_line_deleted_at" ON "supplier_order_line" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_order_line_supplier_order_id_order_line_item_id_supplier_product_id_unique" ON "supplier_order_line" ("supplier_order_id", "order_line_item_id", "supplier_product_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "shipment" ("id" text not null, "supplier_order_id" text not null, "carrier" text not null, "tracking_number" text not null, "tracking_url" text null, "shipped_at" timestamptz null, "delivered_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "shipment_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_shipment_supplier_order_id" ON "shipment" ("supplier_order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_shipment_deleted_at" ON "shipment" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_shipment_supplier_order_id_tracking_number_unique" ON "shipment" ("supplier_order_id", "tracking_number") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "order_stage_event" ("id" text not null, "supplier_order_id" text not null, "stage" text check ("stage" in ('RECEIVED', 'PREPARING', 'SHIPPED', 'DELIVERED', 'CANCELLED')) not null, "supplier_status" text null, "source" text check ("source" in ('callback', 'poll', 'operator')) not null, "recorded_by" text null, "occurred_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "order_stage_event_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_order_stage_event_supplier_order_id" ON "order_stage_event" ("supplier_order_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_order_stage_event_deleted_at" ON "order_stage_event" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_order_stage_event_supplier_order_id_stage_unique" ON "order_stage_event" ("supplier_order_id", "stage") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "shipping_rate" ("id" text not null, "shipping_method_id" text not null, "country_code" text not null, "weight_from_g" integer not null, "weight_to_g" integer not null, "cost_amount" numeric not null, "currency_code" text not null, "handling_days_min" integer not null, "handling_days_max" integer not null, "transit_days_min" integer not null, "transit_days_max" integer not null, "synced_at" timestamptz not null, "raw_cost_amount" jsonb not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "shipping_rate_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_shipping_rate_shipping_method_id" ON "shipping_rate" ("shipping_method_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_shipping_rate_deleted_at" ON "shipping_rate" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_shipping_rate_shipping_method_id_country_code_weight_from_g_unique" ON "shipping_rate" ("shipping_method_id", "country_code", "weight_from_g") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "supplier_product" add constraint "supplier_product_supplier_id_foreign" foreign key ("supplier_id") references "supplier" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "supplier_shipping_method" add constraint "supplier_shipping_method_supplier_id_foreign" foreign key ("supplier_id") references "supplier" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "supplier_order" add constraint "supplier_order_shipping_method_id_foreign" foreign key ("shipping_method_id") references "supplier_shipping_method" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "supplier_order_line" add constraint "supplier_order_line_supplier_order_id_foreign" foreign key ("supplier_order_id") references "supplier_order" ("id") on update cascade on delete cascade;`,
    );
    this.addSql(
      `alter table if exists "supplier_order_line" add constraint "supplier_order_line_supplier_product_id_foreign" foreign key ("supplier_product_id") references "supplier_product" ("id") on update cascade;`,
    );

    this.addSql(
      `alter table if exists "shipment" add constraint "shipment_supplier_order_id_foreign" foreign key ("supplier_order_id") references "supplier_order" ("id") on update cascade on delete cascade;`,
    );

    this.addSql(
      `alter table if exists "order_stage_event" add constraint "order_stage_event_supplier_order_id_foreign" foreign key ("supplier_order_id") references "supplier_order" ("id") on update cascade on delete cascade;`,
    );

    this.addSql(
      `alter table if exists "shipping_rate" add constraint "shipping_rate_shipping_method_id_foreign" foreign key ("shipping_method_id") references "supplier_shipping_method" ("id") on update cascade;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "supplier_product" drop constraint if exists "supplier_product_supplier_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "supplier_shipping_method" drop constraint if exists "supplier_shipping_method_supplier_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "supplier_order_line" drop constraint if exists "supplier_order_line_supplier_product_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "supplier_order" drop constraint if exists "supplier_order_shipping_method_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "shipping_rate" drop constraint if exists "shipping_rate_shipping_method_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "supplier_order_line" drop constraint if exists "supplier_order_line_supplier_order_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "shipment" drop constraint if exists "shipment_supplier_order_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "order_stage_event" drop constraint if exists "order_stage_event_supplier_order_id_foreign";`,
    );

    this.addSql(`drop table if exists "supplier" cascade;`);

    this.addSql(`drop table if exists "supplier_product" cascade;`);

    this.addSql(`drop table if exists "supplier_shipping_method" cascade;`);

    this.addSql(`drop table if exists "supplier_order" cascade;`);

    this.addSql(`drop table if exists "supplier_order_line" cascade;`);

    this.addSql(`drop table if exists "shipment" cascade;`);

    this.addSql(`drop table if exists "order_stage_event" cascade;`);

    this.addSql(`drop table if exists "shipping_rate" cascade;`);
  }
}
