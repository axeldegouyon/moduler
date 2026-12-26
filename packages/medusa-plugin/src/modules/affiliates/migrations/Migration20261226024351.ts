import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261226024351 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "commission_entry" add column if not exists "is_held" boolean not null default false;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "commission_entry" drop column if exists "is_held";`);
  }
}
