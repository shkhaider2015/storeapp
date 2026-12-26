import { MigrationInterface, QueryRunner } from 'typeorm';
import { appRole } from '../migration-helpers';

const TEMPLATE_EVENTS = `'OTP', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'ACCOUNT_EXISTS'`;
const ORDER_EVENTS = `'ORDER_CONFIRMATION', 'ORDER_CANCELLED'`;
const NEW_EVENTS = `'ORDER_UPDATED', 'ORDER_TRACKING_LINK'`;
const STAFF_EVENTS = `'STAFF_INVITE', 'STAFF_PASSWORD_RESET'`;

/** Staff writing about an order: never changed or deleted afterwards. */
const APPEND_ONLY = ['order_edits', 'order_notes'] as const;

const COUNTERS = `"cod_orders" >= 0 AND "delivered" >= 0 AND "refused" >= 0 AND "returned_rto" >= 0 AND "cancelled" >= 0`;

function eventCheck(table: string, column: string, events: string): string {
  return `ALTER TABLE "${table}" ADD CONSTRAINT "ck_${table}_event" CHECK ("${column}" IN (${events}))`;
}

async function setEventChecks(queryRunner: QueryRunner, orderEvents: string): Promise<void> {
  await queryRunner.query(`ALTER TABLE "message_logs" DROP CONSTRAINT "ck_message_logs_event"`);
  await queryRunner.query(
    eventCheck(
      'message_logs',
      'template_event',
      `${TEMPLATE_EVENTS}, ${orderEvents}, ${STAFF_EVENTS}`,
    ),
  );
  await queryRunner.query(
    `ALTER TABLE "message_templates" DROP CONSTRAINT "ck_message_templates_event"`,
  );
  await queryRunner.query(
    eventCheck('message_templates', 'event', `${TEMPLATE_EVENTS}, ${orderEvents}`),
  );
}

/**
 * Order administration (Phase 12): couriers and the cities they serve, staff edits and notes
 * on orders, the courier chosen at confirmation, holds, and calls nobody answered
 * (docs/02-data-model.md §7, §9).
 */
export class AddOrderAdministration1798291850507 implements MigrationInterface {
  name = 'AddOrderAdministration1798291850507';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "couriers" (
                "id" uuid NOT NULL,
                "code" text NOT NULL,
                "name" text NOT NULL,
                "is_active" boolean NOT NULL DEFAULT false,
                "tracking_url_template" text,
                "sort_order" integer NOT NULL DEFAULT '0',
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_couriers_code" CHECK ("code" IN ('MOCK', 'POSTEX', 'TCS')),
                CONSTRAINT "pk_couriers" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_couriers_code" ON "couriers" ("code")
        `);
    await queryRunner.query(`
            CREATE TABLE "courier_city_coverage" (
                "id" uuid NOT NULL,
                "courier_id" uuid NOT NULL,
                "city_id" uuid NOT NULL,
                "courier_city_code" text,
                "courier_city_name" text,
                "api_serviceable" boolean NOT NULL DEFAULT false,
                "api_cod_available" boolean NOT NULL DEFAULT false,
                "admin_override" text,
                "override_reason" text,
                "override_by" uuid,
                "override_at" TIMESTAMP WITH TIME ZONE,
                "last_synced_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_courier_city_coverage_override_set" CHECK (
                    ("admin_override" IS NULL) = ("override_at" IS NULL)
                ),
                CONSTRAINT "ck_courier_city_coverage_override" CHECK ("admin_override" IN ('ALLOW', 'BLOCK')),
                CONSTRAINT "pk_courier_city_coverage" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_courier_city_coverage_override_by" ON "courier_city_coverage" ("override_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_courier_city_coverage_city" ON "courier_city_coverage" ("city_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_courier_city_coverage" ON "courier_city_coverage" ("courier_id", "city_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_edits" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "edited_by" uuid NOT NULL,
                "reason" text NOT NULL,
                "parts" text array NOT NULL,
                "changes" jsonb NOT NULL,
                "total_before" bigint NOT NULL,
                "total_after" bigint NOT NULL,
                "balance_action" text NOT NULL,
                "balance_amount" bigint NOT NULL DEFAULT '0',
                "restarted" boolean NOT NULL DEFAULT false,
                "courier_action" text NOT NULL DEFAULT 'NONE',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_order_edits_amounts" CHECK (
                    "total_before" >= 0
                    AND "total_after" >= 0
                    AND "balance_amount" >= 0
                ),
                CONSTRAINT "ck_order_edits_courier_action" CHECK (
                    "courier_action" IN ('NONE', 'UPDATE', 'REBOOK', 'CANCEL')
                ),
                CONSTRAINT "ck_order_edits_balance_action" CHECK (
                    "balance_action" IN (
                        'NONE',
                        'REFUND_DUE',
                        'COLLECT_DIFFERENCE',
                        'COD_AMOUNT_UPDATED'
                    )
                ),
                CONSTRAINT "pk_order_edits" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_edits_edited_by" ON "order_edits" ("edited_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_edits_order" ON "order_edits" ("order_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_notes" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "kind" text NOT NULL,
                "body" text,
                "created_by" uuid NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_order_notes_body" CHECK (
                    "kind" <> 'NOTE'
                    OR "body" IS NOT NULL
                ),
                CONSTRAINT "ck_order_notes_kind" CHECK (
                    "kind" IN ('NOTE', 'CALL_REACHED', 'CALL_UNREACHABLE')
                ),
                CONSTRAINT "pk_order_notes" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_notes_created_by" ON "order_notes" ("created_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_notes_order" ON "order_notes" ("order_id", "created_at")
        `);
    await queryRunner.query(`
            ALTER TABLE "phone_risk_profiles"
            ADD "unreachable" integer NOT NULL DEFAULT '0'
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "shipping_fee_override" bigint
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "selected_courier_id" uuid
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "confirmed_at" TIMESTAMP WITH TIME ZONE
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "confirmed_by" uuid
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD "held_from_status" text
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts"
            ADD "created_by" uuid
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_review" ON "orders" ("created_at")
            WHERE "requires_manual_review"
                AND "status" = 'PENDING_CONFIRMATION'
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_confirmed_by" ON "orders" ("confirmed_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_selected_courier" ON "orders" ("selected_courier_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_order_discounts_manual" ON "order_discounts" ("order_id")
            WHERE "source" = 'MANUAL_ADMIN'
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_discounts_created_by" ON "order_discounts" ("created_by")
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "ck_orders_shipping_fee_override" CHECK ("shipping_fee_override" >= 0)
        `);
    // Orders held before this column existed waited to be picked: they resume at CONFIRMED.
    // Not a status change: the new column gets the value it would have had.
    await queryRunner.query(
      `UPDATE "orders" SET "held_from_status" = 'CONFIRMED' WHERE "status" = 'ON_HOLD'`,
    );
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "ck_orders_held_from_status" CHECK (
                    "held_from_status" IN ('CONFIRMED', 'PICKING', 'VERIFYING', 'PACKING')
                )
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "ck_orders_held_from" CHECK (
                    "status" <> 'ON_HOLD'
                    OR "held_from_status" IS NOT NULL
                )
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "fk_orders_selected_courier" FOREIGN KEY ("selected_courier_id") REFERENCES "couriers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "fk_orders_confirmed_by" FOREIGN KEY ("confirmed_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage"
            ADD CONSTRAINT "fk_courier_city_coverage_courier" FOREIGN KEY ("courier_id") REFERENCES "couriers"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage"
            ADD CONSTRAINT "fk_courier_city_coverage_city" FOREIGN KEY ("city_id") REFERENCES "cities"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage"
            ADD CONSTRAINT "fk_courier_city_coverage_override_by" FOREIGN KEY ("override_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_edits"
            ADD CONSTRAINT "fk_order_edits_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_edits"
            ADD CONSTRAINT "fk_order_edits_edited_by" FOREIGN KEY ("edited_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts"
            ADD CONSTRAINT "fk_order_discounts_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_notes"
            ADD CONSTRAINT "fk_order_notes_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_notes"
            ADD CONSTRAINT "fk_order_notes_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // --- Hand-written from here ---
    await queryRunner.query(
      `ALTER TABLE "phone_risk_profiles" DROP CONSTRAINT "ck_phone_risk_profiles_counters"`,
    );
    await queryRunner.query(
      `ALTER TABLE "phone_risk_profiles" ADD CONSTRAINT "ck_phone_risk_profiles_counters" CHECK (${COUNTERS} AND "unreachable" >= 0)`,
    );
    await setEventChecks(queryRunner, `${ORDER_EVENTS}, ${NEW_EVENTS}`);
    const app = appRole(queryRunner);
    for (const table of APPEND_ONLY) {
      await queryRunner.query(`
            CREATE TRIGGER "trg_${table}_append_only"
            BEFORE UPDATE OR DELETE ON "${table}"
            FOR EACH ROW EXECUTE FUNCTION forbid_modification()
          `);
      await queryRunner.query(`
            CREATE TRIGGER "trg_${table}_no_truncate"
            BEFORE TRUNCATE ON "${table}"
            FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()
          `);
      await queryRunner.query(`REVOKE UPDATE, DELETE, TRUNCATE ON "${table}" FROM ${app}`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DELETE FROM "message_logs" WHERE "template_event" IN (${NEW_EVENTS})`);
    await queryRunner.query(`DELETE FROM "message_templates" WHERE "event" IN (${NEW_EVENTS})`);
    await setEventChecks(queryRunner, ORDER_EVENTS);
    await queryRunner.query(
      `ALTER TABLE "phone_risk_profiles" DROP CONSTRAINT "ck_phone_risk_profiles_counters"`,
    );
    await queryRunner.query(
      `ALTER TABLE "phone_risk_profiles" ADD CONSTRAINT "ck_phone_risk_profiles_counters" CHECK (${COUNTERS})`,
    );
    await queryRunner.query(`
            ALTER TABLE "order_notes" DROP CONSTRAINT "fk_order_notes_created_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_notes" DROP CONSTRAINT "fk_order_notes_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts" DROP CONSTRAINT "fk_order_discounts_created_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_edits" DROP CONSTRAINT "fk_order_edits_edited_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_edits" DROP CONSTRAINT "fk_order_edits_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage" DROP CONSTRAINT "fk_courier_city_coverage_override_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage" DROP CONSTRAINT "fk_courier_city_coverage_city"
        `);
    await queryRunner.query(`
            ALTER TABLE "courier_city_coverage" DROP CONSTRAINT "fk_courier_city_coverage_courier"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_confirmed_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_selected_courier"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "ck_orders_held_from"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "ck_orders_held_from_status"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "ck_orders_shipping_fee_override"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_discounts_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_order_discounts_manual"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_selected_courier"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_confirmed_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_review"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts" DROP COLUMN "created_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "held_from_status"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "confirmed_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "confirmed_at"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "selected_courier_id"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP COLUMN "shipping_fee_override"
        `);
    await queryRunner.query(`
            ALTER TABLE "phone_risk_profiles" DROP COLUMN "unreachable"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_notes_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_notes_created_by"
        `);
    await queryRunner.query(`
            DROP TABLE "order_notes"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_edits_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_edits_edited_by"
        `);
    await queryRunner.query(`
            DROP TABLE "order_edits"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_courier_city_coverage"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_courier_city_coverage_city"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_courier_city_coverage_override_by"
        `);
    await queryRunner.query(`
            DROP TABLE "courier_city_coverage"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_couriers_code"
        `);
    await queryRunner.query(`
            DROP TABLE "couriers"
        `);
  }
}
