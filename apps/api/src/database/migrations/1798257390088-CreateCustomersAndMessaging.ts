import { MigrationInterface, QueryRunner } from 'typeorm';

const STATUS_ENTITY_TYPES_BEFORE = `'ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND', 'STAFF_USER', 'CATEGORY', 'IMAGE', 'PRODUCT', 'PRODUCT_VARIANT'`;

/**
 * Customer accounts and addresses, the cities addresses point to, message templates and
 * logs, and the webhook deduplication table (docs/02-data-model.md).
 */
export class CreateCustomersAndMessaging1798257390088 implements MigrationInterface {
  name = 'CreateCustomersAndMessaging1798257390088';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "webhook_events" (
                "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                "source" text NOT NULL,
                "event_id" text NOT NULL,
                "status" text NOT NULL,
                "payload_hash" text NOT NULL,
                "error" text,
                "received_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "processed_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_webhook_events_status" CHECK (
                    "status" IN ('RECEIVED', 'PROCESSED', 'IGNORED', 'FAILED')
                ),
                CONSTRAINT "pk_webhook_events" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_webhook_events_received_at" ON "webhook_events" ("received_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_webhook_events_source_event" ON "webhook_events" ("source", "event_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "cities" (
                "id" uuid NOT NULL,
                "name_en" text NOT NULL,
                "name_ur" text NOT NULL,
                "province" text NOT NULL,
                "is_active" boolean NOT NULL DEFAULT true,
                "aliases" text array NOT NULL DEFAULT '{}',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_cities_province" CHECK (
                    "province" IN (
                        'PUNJAB',
                        'SINDH',
                        'KHYBER_PAKHTUNKHWA',
                        'BALOCHISTAN',
                        'ISLAMABAD',
                        'AZAD_KASHMIR',
                        'GILGIT_BALTISTAN'
                    )
                ),
                CONSTRAINT "pk_cities" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_cities_name" ON "cities" ("province", "name_en")
        `);
    await queryRunner.query(`
            CREATE TABLE "customers" (
                "id" uuid NOT NULL,
                "full_name" text,
                "email" citext,
                "email_verified_at" TIMESTAMP WITH TIME ZONE,
                "phone_e164" text,
                "phone_verified_at" TIMESTAMP WITH TIME ZONE,
                "password_hash" text,
                "preferred_locale" text NOT NULL DEFAULT 'en',
                "status" text NOT NULL DEFAULT 'ACTIVE',
                "marketing_opt_in" boolean NOT NULL DEFAULT false,
                "failed_login_count" integer NOT NULL DEFAULT '0',
                "locked_until" TIMESTAMP WITH TIME ZONE,
                "last_login_at" TIMESTAMP WITH TIME ZONE,
                "anonymized_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_customers_identifier" CHECK (
                    "email" IS NOT NULL
                    OR "phone_e164" IS NOT NULL
                    OR "anonymized_at" IS NOT NULL
                ),
                CONSTRAINT "ck_customers_failed_login_count" CHECK ("failed_login_count" >= 0),
                CONSTRAINT "ck_customers_locale" CHECK ("preferred_locale" IN ('en', 'ur')),
                CONSTRAINT "ck_customers_status" CHECK ("status" IN ('ACTIVE', 'SUSPENDED', 'DELETED')),
                CONSTRAINT "pk_customers" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_customers_created_at" ON "customers" ("created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_customers_phone" ON "customers" ("phone_e164")
            WHERE "anonymized_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_customers_email" ON "customers" ("email")
            WHERE "anonymized_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "customer_addresses" (
                "id" uuid NOT NULL,
                "customer_id" uuid NOT NULL,
                "label" text,
                "full_name" text NOT NULL,
                "phone_e164" text NOT NULL,
                "city_id" uuid NOT NULL,
                "area" text,
                "address_line1" text NOT NULL,
                "address_line2" text,
                "landmark" text,
                "postal_code" text,
                "is_default" boolean NOT NULL DEFAULT false,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_customer_addresses" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_customer_addresses_default" ON "customer_addresses" ("customer_id")
            WHERE "is_default"
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_customer_addresses_city" ON "customer_addresses" ("city_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_customer_addresses_customer" ON "customer_addresses" ("customer_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE TABLE "message_logs" (
                "id" uuid NOT NULL,
                "channel" text NOT NULL,
                "recipient" text NOT NULL,
                "template_event" text NOT NULL,
                "locale" text NOT NULL,
                "provider" text,
                "provider_message_id" text,
                "status" text NOT NULL DEFAULT 'QUEUED',
                "error_code" text,
                "error_message" text,
                "attempts" integer NOT NULL DEFAULT '0',
                "fallback_of_id" uuid,
                "order_id" uuid,
                "customer_id" uuid,
                "body_preview" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_message_logs_event" CHECK (
                    "template_event" IN (
                        'OTP',
                        'EMAIL_VERIFY',
                        'PASSWORD_RESET',
                        'ACCOUNT_EXISTS',
                        'STAFF_INVITE',
                        'STAFF_PASSWORD_RESET'
                    )
                ),
                CONSTRAINT "ck_message_logs_locale" CHECK ("locale" IN ('en', 'ur')),
                CONSTRAINT "ck_message_logs_status" CHECK (
                    "status" IN (
                        'QUEUED',
                        'SENT',
                        'DELIVERED',
                        'FAILED',
                        'UNDELIVERED'
                    )
                ),
                CONSTRAINT "ck_message_logs_channel" CHECK ("channel" IN ('SMS', 'WHATSAPP', 'EMAIL')),
                CONSTRAINT "pk_message_logs" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_message_logs_fallback" ON "message_logs" ("fallback_of_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_message_logs_customer" ON "message_logs" ("customer_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_message_logs_recipient" ON "message_logs" ("recipient", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_message_logs_order" ON "message_logs" ("order_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_message_logs_provider_message" ON "message_logs" ("provider", "provider_message_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "message_templates" (
                "id" uuid NOT NULL,
                "event" text NOT NULL,
                "channel" text NOT NULL,
                "locale" text NOT NULL,
                "subject" text,
                "body" text NOT NULL,
                "provider_template_ref" text,
                "is_active" boolean NOT NULL DEFAULT true,
                "version" integer NOT NULL DEFAULT '1',
                "updated_by" uuid,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_message_templates_subject" CHECK (("channel" = 'EMAIL') = ("subject" IS NOT NULL)),
                CONSTRAINT "ck_message_templates_locale" CHECK ("locale" IN ('en', 'ur')),
                CONSTRAINT "ck_message_templates_channel" CHECK ("channel" IN ('SMS', 'WHATSAPP', 'EMAIL')),
                CONSTRAINT "ck_message_templates_event" CHECK (
                    "event" IN (
                        'OTP',
                        'EMAIL_VERIFY',
                        'PASSWORD_RESET',
                        'ACCOUNT_EXISTS'
                    )
                ),
                CONSTRAINT "pk_message_templates" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_message_templates_updated_by" ON "message_templates" ("updated_by")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_message_templates_key" ON "message_templates" ("event", "channel", "locale")
        `);
    await queryRunner.query(`
            ALTER TABLE "customer_addresses"
            ADD CONSTRAINT "fk_customer_addresses_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "customer_addresses"
            ADD CONSTRAINT "fk_customer_addresses_city" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs"
            ADD CONSTRAINT "fk_message_logs_fallback_of" FOREIGN KEY ("fallback_of_id") REFERENCES "message_logs"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs"
            ADD CONSTRAINT "fk_message_logs_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "message_templates"
            ADD CONSTRAINT "fk_message_templates_updated_by" FOREIGN KEY ("updated_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);

    // --- Hand-written: message status changes go through the state machine (rule 6) ---
    // TypeORM does not diff CHECK constraints.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE}, 'MESSAGE'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOT VALID: status_history is append-only, so MESSAGE rows written since stay.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE})) NOT VALID
        `);
    await queryRunner.query(`
            ALTER TABLE "message_templates" DROP CONSTRAINT "fk_message_templates_updated_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs" DROP CONSTRAINT "fk_message_logs_customer"
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs" DROP CONSTRAINT "fk_message_logs_fallback_of"
        `);
    await queryRunner.query(`
            ALTER TABLE "customer_addresses" DROP CONSTRAINT "fk_customer_addresses_city"
        `);
    await queryRunner.query(`
            ALTER TABLE "customer_addresses" DROP CONSTRAINT "fk_customer_addresses_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_message_templates_key"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_message_templates_updated_by"
        `);
    await queryRunner.query(`
            DROP TABLE "message_templates"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_message_logs_provider_message"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_message_logs_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_message_logs_recipient"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_message_logs_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_message_logs_fallback"
        `);
    await queryRunner.query(`
            DROP TABLE "message_logs"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_customer_addresses_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_customer_addresses_city"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_customer_addresses_default"
        `);
    await queryRunner.query(`
            DROP TABLE "customer_addresses"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_customers_email"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_customers_phone"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_customers_created_at"
        `);
    await queryRunner.query(`
            DROP TABLE "customers"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_cities_name"
        `);
    await queryRunner.query(`
            DROP TABLE "cities"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_webhook_events_source_event"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_webhook_events_received_at"
        `);
    await queryRunner.query(`
            DROP TABLE "webhook_events"
        `);
  }
}
