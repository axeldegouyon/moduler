import { Migration } from "@medusajs/framework/mikro-orm/migrations";

export class Migration20261223214929 extends Migration {
  override async up(): Promise<void> {
    this.addSql(
      `alter table if exists "event_delivery" drop constraint if exists "event_delivery_event_id_sink_endpoint_id_unique";`,
    );
    this.addSql(
      `alter table if exists "event_delivery" drop constraint if exists "event_delivery_event_id_sink_unique";`,
    );
    this.addSql(
      `alter table if exists "inbound_webhook" drop constraint if exists "inbound_webhook_source_external_event_id_unique";`,
    );
    this.addSql(
      `create table if not exists "consent_record" ("id" text not null, "subject_id" text not null, "customer_id" text null, "purpose" text check ("purpose" in ('ANALYTICS', 'MARKETING')) not null, "granted" boolean not null, "policy_version" text not null, "recorded_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "consent_record_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consent_record_deleted_at" ON "consent_record" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consent_record_subject_id_purpose_recorded_at" ON "consent_record" ("subject_id", "purpose", "recorded_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_consent_record_customer_id_purpose_recorded_at" ON "consent_record" ("customer_id", "purpose", "recorded_at") WHERE customer_id IS NOT NULL AND deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "event_outbox" ("event_id" text not null, "name" text not null, "schema_version" integer not null, "subject_id" text not null, "customer_id" text null, "properties" jsonb not null, "occurred_at" timestamptz not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_outbox_pkey" primary key ("event_id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_outbox_subject_id" ON "event_outbox" ("subject_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_outbox_customer_id" ON "event_outbox" ("customer_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_outbox_deleted_at" ON "event_outbox" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "inbound_webhook" ("id" text not null, "source" text not null, "external_event_id" text not null, "received_at" timestamptz not null, "processed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "inbound_webhook_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_inbound_webhook_deleted_at" ON "inbound_webhook" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_inbound_webhook_source_external_event_id_unique" ON "inbound_webhook" ("source", "external_event_id") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "privacy_request" ("id" text not null, "email_hash" text not null, "kind" text check ("kind" in ('EXPORT', 'ERASE')) not null, "requested_at" timestamptz not null, "verified_at" timestamptz null, "completed_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "privacy_request_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_privacy_request_email_hash" ON "privacy_request" ("email_hash") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_privacy_request_deleted_at" ON "privacy_request" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "webhook_endpoint" ("id" text not null, "url" text not null, "event_types" text[] not null, "purpose" text check ("purpose" in ('OPERATIONS', 'MARKETING')) not null, "secret_encrypted" text not null, "is_active" boolean not null default true, "consecutive_failures" integer not null default 0, "updated_by" text not null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "webhook_endpoint_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_webhook_endpoint_deleted_at" ON "webhook_endpoint" ("deleted_at") WHERE deleted_at IS NULL;`,
    );

    this.addSql(
      `create table if not exists "event_delivery" ("id" text not null, "event_id" text not null, "sink" text not null, "endpoint_id" text null, "status" text check ("status" in ('PENDING', 'SENT', 'SKIPPED_NO_CONSENT', 'SKIPPED_NO_EMAIL', 'FAILED')) not null default 'PENDING', "attempts" integer not null default 0, "next_attempt_at" timestamptz null, "response_code" integer null, "sent_at" timestamptz null, "created_at" timestamptz not null default now(), "updated_at" timestamptz not null default now(), "deleted_at" timestamptz null, constraint "event_delivery_pkey" primary key ("id"));`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_delivery_event_id" ON "event_delivery" ("event_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_delivery_endpoint_id" ON "event_delivery" ("endpoint_id") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_delivery_deleted_at" ON "event_delivery" ("deleted_at") WHERE deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_delivery_event_id_sink_unique" ON "event_delivery" ("event_id", "sink") WHERE endpoint_id IS NULL AND deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE UNIQUE INDEX IF NOT EXISTS "IDX_event_delivery_event_id_sink_endpoint_id_unique" ON "event_delivery" ("event_id", "sink", "endpoint_id") WHERE endpoint_id IS NOT NULL AND deleted_at IS NULL;`,
    );
    this.addSql(
      `CREATE INDEX IF NOT EXISTS "IDX_event_delivery_next_attempt_at" ON "event_delivery" ("next_attempt_at") WHERE status = 'PENDING' AND deleted_at IS NULL;`,
    );

    this.addSql(
      `alter table if exists "event_delivery" add constraint "event_delivery_event_id_foreign" foreign key ("event_id") references "event_outbox" ("event_id") on update cascade on delete cascade;`,
    );
    this.addSql(
      `alter table if exists "event_delivery" add constraint "event_delivery_endpoint_id_foreign" foreign key ("endpoint_id") references "webhook_endpoint" ("id") on update cascade on delete set null;`,
    );
  }

  override async down(): Promise<void> {
    this.addSql(
      `alter table if exists "event_delivery" drop constraint if exists "event_delivery_event_id_foreign";`,
    );

    this.addSql(
      `alter table if exists "event_delivery" drop constraint if exists "event_delivery_endpoint_id_foreign";`,
    );

    this.addSql(`drop table if exists "consent_record" cascade;`);

    this.addSql(`drop table if exists "event_outbox" cascade;`);

    this.addSql(`drop table if exists "inbound_webhook" cascade;`);

    this.addSql(`drop table if exists "privacy_request" cascade;`);

    this.addSql(`drop table if exists "webhook_endpoint" cascade;`);

    this.addSql(`drop table if exists "event_delivery" cascade;`);
  }
}
