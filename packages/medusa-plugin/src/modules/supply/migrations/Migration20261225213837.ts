import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261225213837 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "supplier" drop constraint if exists "supplier_is_active_unique";`,
    );
    this.addSql(`drop index if exists "IDX_supplier_adapter_key_unique";`);

    this.addSql(
      `alter table if exists "supplier" add column if not exists "settings" jsonb not null default '{}';`,
    );
    this.addSql(
      `alter table if exists "supplier" alter column "is_active" type boolean using ("is_active"::boolean);`,
    );
    this.addSql(`alter table if exists "supplier" alter column "is_active" set default false;`);
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_is_active_unique" ON "supplier" ("is_active") WHERE is_active = true and deleted_at is null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`drop index if exists "IDX_supplier_is_active_unique";`);
    this.addSql(`alter table if exists "supplier" drop column if exists "settings";`);

    this.addSql(
      `alter table if exists "supplier" alter column "is_active" type boolean using ("is_active"::boolean);`,
    );
    this.addSql(`alter table if exists "supplier" alter column "is_active" set default true;`);
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_supplier_adapter_key_unique" ON "supplier" ("adapter_key") WHERE deleted_at IS NULL;`,
    );
  }
}
