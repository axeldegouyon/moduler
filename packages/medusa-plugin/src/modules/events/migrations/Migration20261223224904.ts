import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223224904 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "event_outbox" add column if not exists "user_agent" text null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(`alter table if exists "event_outbox" drop column if exists "user_agent";`);
  }
}
