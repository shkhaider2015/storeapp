import { MigrationInterface, QueryRunner } from 'typeorm';
import { appRole } from '../migration-helpers';

/** Order statuses whose items are sold but still on our shelf (COMMITTED_ORDER_STATUSES). */
const COMMITTED = `'PENDING_PAYMENT', 'PENDING_CONFIRMATION', 'CONFIRMED', 'PICKING', 'PICKED',
  'VERIFYING', 'VERIFIED', 'PACKING', 'READY_FOR_COURIER', 'ON_HOLD'`;

const TEMPLATE_EVENTS = `'OTP', 'EMAIL_VERIFY', 'PASSWORD_RESET', 'ACCOUNT_EXISTS'`;
const ORDER_EVENTS = `'ORDER_CONFIRMATION', 'ORDER_CANCELLED'`;
const STAFF_EVENTS = `'STAFF_INVITE', 'STAFF_PASSWORD_RESET'`;

/** Records of money are never deleted (CLAUDE.md rule 7). */
const NEVER_DELETED = ['orders', 'order_items', 'order_discounts', 'payments'] as const;

function eventCheck(table: string, column: string, events: string): string {
  return `ALTER TABLE "${table}" ADD CONSTRAINT "ck_${table}_event" CHECK ("${column}" IN (${events}))`;
}

/**
 * Orders with their items, discounts and yearly numbers, online payment attempts with the
 * gateway log, and what we know about phone numbers paying cash on delivery
 * (docs/02-data-model.md §9, §10, §15).
 */

export class CreateOrdersAndPayments1798278456777 implements MigrationInterface {
  name = 'CreateOrdersAndPayments1798278456777';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "phone_risk_profiles" (
                "id" uuid NOT NULL,
                "phone_e164" text NOT NULL,
                "cod_orders" integer NOT NULL DEFAULT '0',
                "delivered" integer NOT NULL DEFAULT '0',
                "refused" integer NOT NULL DEFAULT '0',
                "returned_rto" integer NOT NULL DEFAULT '0',
                "cancelled" integer NOT NULL DEFAULT '0',
                "last_refused_at" TIMESTAMP WITH TIME ZONE,
                "status" text NOT NULL DEFAULT 'NORMAL',
                "status_reason" text,
                "status_set_by" uuid,
                "status_set_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_phone_risk_profiles_counters" CHECK (
                    "cod_orders" >= 0
                    AND "delivered" >= 0
                    AND "refused" >= 0
                    AND "returned_rto" >= 0
                    AND "cancelled" >= 0
                ),
                CONSTRAINT "ck_phone_risk_profiles_status" CHECK ("status" IN ('NORMAL', 'FLAGGED', 'BLOCKED')),
                CONSTRAINT "pk_phone_risk_profiles" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_phone_risk_profiles_set_by" ON "phone_risk_profiles" ("status_set_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_phone_risk_profiles_status" ON "phone_risk_profiles" ("status", "updated_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_phone_risk_profiles_phone" ON "phone_risk_profiles" ("phone_e164")
        `);
    await queryRunner.query(`
            CREATE TABLE "orders" (
                "id" uuid NOT NULL,
                "order_number" text NOT NULL,
                "tracking_token" text NOT NULL,
                "customer_id" uuid,
                "locale" text NOT NULL,
                "payment_method" text NOT NULL,
                "status" text NOT NULL,
                "payment_status" text NOT NULL,
                "contact_name" text NOT NULL,
                "contact_phone_e164" text NOT NULL,
                "contact_email" citext,
                "ship_full_name" text NOT NULL,
                "ship_phone_e164" text NOT NULL,
                "ship_city_id" uuid NOT NULL,
                "ship_city_name_en" text NOT NULL,
                "ship_city_name_ur" text NOT NULL,
                "ship_area" text,
                "ship_address_line1" text NOT NULL,
                "ship_address_line2" text,
                "ship_landmark" text,
                "ship_postal_code" text,
                "currency" character(3) NOT NULL,
                "subtotal" bigint NOT NULL,
                "discount_total" bigint NOT NULL DEFAULT '0',
                "shipping_fee" bigint NOT NULL DEFAULT '0',
                "cod_fee" bigint NOT NULL DEFAULT '0',
                "tax_total" bigint NOT NULL DEFAULT '0',
                "total" bigint NOT NULL,
                "paid_total" bigint NOT NULL DEFAULT '0',
                "refunded_total" bigint NOT NULL DEFAULT '0',
                "coupon_id" uuid,
                "coupon_code" text,
                "reservation_expires_at" TIMESTAMP WITH TIME ZONE,
                "requires_manual_review" boolean NOT NULL DEFAULT false,
                "risk_score" integer NOT NULL DEFAULT '0',
                "risk_signals" jsonb NOT NULL DEFAULT '[]',
                "customer_note" text,
                "cancelled_at" TIMESTAMP WITH TIME ZONE,
                "cancelled_by_type" text,
                "cancelled_by" uuid,
                "cancel_reason_code" text,
                "cancel_note" text,
                "placed_ip" inet,
                "placed_user_agent" text,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_orders_reservation" CHECK (
                    "status" <> 'PENDING_PAYMENT'
                    OR "reservation_expires_at" IS NOT NULL
                ),
                CONSTRAINT "ck_orders_coupon" CHECK (("coupon_id" IS NULL) = ("coupon_code" IS NULL)),
                CONSTRAINT "ck_orders_total" CHECK (
                    "total" = "subtotal" - "discount_total" + "shipping_fee" + "cod_fee" + "tax_total"
                ),
                CONSTRAINT "ck_orders_amounts" CHECK (
                    "subtotal" >= 0
                    AND "discount_total" BETWEEN 0 AND "subtotal"
                    AND "shipping_fee" >= 0
                    AND "cod_fee" >= 0
                    AND "tax_total" >= 0
                    AND "paid_total" >= 0
                    AND "refunded_total" BETWEEN 0 AND "paid_total"
                ),
                CONSTRAINT "ck_orders_locale" CHECK ("locale" IN ('en', 'ur')),
                CONSTRAINT "ck_orders_payment_method" CHECK ("payment_method" IN ('ONLINE', 'COD')),
                CONSTRAINT "ck_orders_payment_status" CHECK (
                    "payment_status" IN (
                        'UNPAID',
                        'FAILED',
                        'EXPIRED',
                        'PAID',
                        'COD_PENDING',
                        'COLLECTED_BY_COURIER',
                        'SETTLED',
                        'VOIDED',
                        'PARTIALLY_REFUNDED',
                        'REFUNDED'
                    )
                ),
                CONSTRAINT "ck_orders_status" CHECK (
                    "status" IN (
                        'PENDING_PAYMENT',
                        'PENDING_CONFIRMATION',
                        'CONFIRMED',
                        'PICKING',
                        'PICKED',
                        'VERIFYING',
                        'VERIFIED',
                        'PACKING',
                        'READY_FOR_COURIER',
                        'HANDED_TO_COURIER',
                        'IN_TRANSIT',
                        'OUT_FOR_DELIVERY',
                        'DELIVERED',
                        'DELIVERY_FAILED',
                        'RETURNING',
                        'RETURNED',
                        'ON_HOLD',
                        'CANCELLED',
                        'LOST'
                    )
                ),
                CONSTRAINT "pk_orders" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_reservation" ON "orders" ("reservation_expires_at")
            WHERE "status" = 'PENDING_PAYMENT'
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_created_at" ON "orders" ("created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_coupon" ON "orders" ("coupon_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_ship_city" ON "orders" ("ship_city_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_placed_ip" ON "orders" ("placed_ip", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_contact_email" ON "orders" ("contact_email")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_contact_phone" ON "orders" ("contact_phone_e164", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_customer" ON "orders" ("customer_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_payment_status" ON "orders" ("payment_status")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_orders_status" ON "orders" ("status", "created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_orders_tracking_token" ON "orders" ("tracking_token")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_orders_order_number" ON "orders" ("order_number")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_discounts" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "source" text NOT NULL,
                "coupon_id" uuid,
                "code" text,
                "type" text NOT NULL,
                "amount" bigint NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_order_discounts_coupon" CHECK (
                    "source" <> 'COUPON'
                    OR "coupon_id" IS NOT NULL
                ),
                CONSTRAINT "ck_order_discounts_amount" CHECK ("amount" >= 0),
                CONSTRAINT "ck_order_discounts_type" CHECK (
                    "type" IN ('PERCENTAGE', 'FIXED', 'FREE_SHIPPING')
                ),
                CONSTRAINT "ck_order_discounts_source" CHECK ("source" IN ('COUPON', 'MANUAL_ADMIN')),
                CONSTRAINT "pk_order_discounts" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_discounts_coupon" ON "order_discounts" ("coupon_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_discounts_order" ON "order_discounts" ("order_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_items" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "position" smallint NOT NULL,
                "product_id" uuid NOT NULL,
                "variant_id" uuid NOT NULL,
                "sku" text NOT NULL,
                "product_slug" text NOT NULL,
                "product_name_en" text NOT NULL,
                "product_name_ur" text NOT NULL,
                "variant_options" jsonb NOT NULL DEFAULT '[]',
                "image_id" uuid,
                "is_returnable" boolean NOT NULL,
                "unit_price" bigint NOT NULL,
                "compare_at_price" bigint,
                "quantity" integer NOT NULL,
                "line_subtotal" bigint NOT NULL,
                "discount_amount" bigint NOT NULL DEFAULT '0',
                "line_total" bigint NOT NULL,
                "tax_amount" bigint NOT NULL DEFAULT '0',
                CONSTRAINT "ck_order_items_amounts" CHECK (
                    "unit_price" >= 0
                    AND "line_subtotal" = "unit_price" * "quantity"
                    AND "discount_amount" BETWEEN 0 AND "line_subtotal"
                    AND "line_total" = "line_subtotal" - "discount_amount"
                    AND "tax_amount" >= 0
                ),
                CONSTRAINT "ck_order_items_quantity" CHECK ("quantity" >= 0),
                CONSTRAINT "pk_order_items" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_items_image" ON "order_items" ("image_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_items_variant" ON "order_items" ("variant_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_order_items_product" ON "order_items" ("product_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_order_items_position" ON "order_items" ("order_id", "position")
        `);
    await queryRunner.query(`
            CREATE TABLE "order_number_counters" (
                "year" integer NOT NULL,
                "last_value" integer NOT NULL,
                CONSTRAINT "pk_order_number_counters" PRIMARY KEY ("year")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "payments" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "attempt_no" smallint NOT NULL,
                "provider" text NOT NULL,
                "status" text NOT NULL,
                "amount" bigint NOT NULL,
                "currency" character(3) NOT NULL,
                "provider_payment_id" text,
                "redirect_url" text,
                "initiated_at" TIMESTAMP WITH TIME ZONE,
                "completed_at" TIMESTAMP WITH TIME ZONE,
                "failure_code" text,
                "failure_message" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_payments_amount" CHECK ("amount" > 0),
                CONSTRAINT "ck_payments_status" CHECK (
                    "status" IN (
                        'CREATED',
                        'PENDING',
                        'SUCCEEDED',
                        'FAILED',
                        'CANCELLED',
                        'EXPIRED'
                    )
                ),
                CONSTRAINT "pk_payments" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_payments_open" ON "payments" ("initiated_at")
            WHERE "status" = 'PENDING'
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_payments_provider_payment" ON "payments" ("provider", "provider_payment_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_payments_succeeded" ON "payments" ("order_id")
            WHERE "status" = 'SUCCEEDED'
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_payments_order_attempt" ON "payments" ("order_id", "attempt_no")
        `);
    await queryRunner.query(`
            CREATE TABLE "payment_transactions" (
                "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                "payment_id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "provider" text NOT NULL,
                "operation" text NOT NULL,
                "direction" text NOT NULL,
                "http_status" integer,
                "request" jsonb,
                "response" jsonb,
                "provider_event_id" text,
                "duration_ms" integer,
                "error" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_payment_transactions_direction" CHECK ("direction" IN ('OUTBOUND', 'INBOUND')),
                CONSTRAINT "ck_payment_transactions_operation" CHECK (
                    "operation" IN (
                        'INITIATE',
                        'VERIFY',
                        'WEBHOOK',
                        'REFUND',
                        'REFUND_STATUS'
                    )
                ),
                CONSTRAINT "pk_payment_transactions" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_payment_transactions_event" ON "payment_transactions" ("provider", "provider_event_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_payment_transactions_payment" ON "payment_transactions" ("payment_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_payment_transactions_order" ON "payment_transactions" ("order_id", "created_at")
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings"
            ADD "cod_review_order_value" bigint
        `);
    await queryRunner.query(`
            ALTER TABLE "phone_risk_profiles"
            ADD CONSTRAINT "fk_phone_risk_profiles_status_set_by" FOREIGN KEY ("status_set_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "fk_orders_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "fk_orders_ship_city" FOREIGN KEY ("ship_city_id") REFERENCES "cities"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "orders"
            ADD CONSTRAINT "fk_orders_coupon" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions"
            ADD CONSTRAINT "fk_coupon_redemptions_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs"
            ADD CONSTRAINT "fk_message_logs_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts"
            ADD CONSTRAINT "fk_order_discounts_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts"
            ADD CONSTRAINT "fk_order_discounts_coupon" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "fk_order_items_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "fk_order_items_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "fk_order_items_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items"
            ADD CONSTRAINT "fk_order_items_image" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "payments"
            ADD CONSTRAINT "fk_payments_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "payment_transactions"
            ADD CONSTRAINT "fk_payment_transactions_payment" FOREIGN KEY ("payment_id") REFERENCES "payments"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "payment_transactions"
            ADD CONSTRAINT "fk_payment_transactions_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // --- Hand-written from here ---
    await queryRunner.query(`ALTER TABLE "message_logs" DROP CONSTRAINT "ck_message_logs_event"`);
    await queryRunner.query(
      eventCheck(
        'message_logs',
        'template_event',
        `${TEMPLATE_EVENTS}, ${ORDER_EVENTS}, ${STAFF_EVENTS}`,
      ),
    );
    await queryRunner.query(
      `ALTER TABLE "message_templates" DROP CONSTRAINT "ck_message_templates_event"`,
    );
    await queryRunner.query(
      eventCheck('message_templates', 'event', `${TEMPLATE_EVENTS}, ${ORDER_EVENTS}`),
    );
    await queryRunner.query(`
            CREATE VIEW "v_variant_stock" AS
            SELECT v.id AS variant_id, v.stock,
                   COALESCE(c.quantity, 0)::int AS committed,
                   (v.stock + COALESCE(c.quantity, 0))::int AS on_hand
              FROM product_variants v
              LEFT JOIN (
                SELECT i.variant_id, sum(i.quantity) AS quantity
                  FROM order_items i
                  JOIN orders o ON o.id = i.order_id
                 WHERE o.status IN (${COMMITTED})
                 GROUP BY i.variant_id) c ON c.variant_id = v.id
        `);
    await queryRunner.query(`
            CREATE TRIGGER "trg_payment_transactions_append_only"
            BEFORE UPDATE OR DELETE ON "payment_transactions"
            FOR EACH ROW EXECUTE FUNCTION forbid_modification()
        `);
    await queryRunner.query(`
            CREATE TRIGGER "trg_payment_transactions_no_truncate"
            BEFORE TRUNCATE ON "payment_transactions"
            FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()
        `);
    const app = appRole(queryRunner);
    await queryRunner.query(
      `REVOKE UPDATE, DELETE, TRUNCATE ON "payment_transactions" FROM ${app}`,
    );
    for (const table of NEVER_DELETED) {
      await queryRunner.query(`REVOKE DELETE, TRUNCATE ON "${table}" FROM ${app}`);
    }
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP VIEW "v_variant_stock"`);
    await queryRunner.query(`ALTER TABLE "message_logs" DROP CONSTRAINT "ck_message_logs_event"`);
    await queryRunner.query(
      `ALTER TABLE "message_templates" DROP CONSTRAINT "ck_message_templates_event"`,
    );
    await queryRunner.query(
      `DELETE FROM "message_logs" WHERE "template_event" IN (${ORDER_EVENTS})`,
    );
    await queryRunner.query(`DELETE FROM "message_templates" WHERE "event" IN (${ORDER_EVENTS})`);
    // Redemptions only come from orders: left behind, they would block migrating up again.
    await queryRunner.query(`DELETE FROM "coupon_redemptions"`);
    await queryRunner.query(`UPDATE "coupons" SET "times_used" = 0 WHERE "times_used" > 0`);
    await queryRunner.query(eventCheck('message_templates', 'event', TEMPLATE_EVENTS));
    await queryRunner.query(
      eventCheck('message_logs', 'template_event', `${TEMPLATE_EVENTS}, ${STAFF_EVENTS}`),
    );
    await queryRunner.query(`
            ALTER TABLE "payment_transactions" DROP CONSTRAINT "fk_payment_transactions_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "payment_transactions" DROP CONSTRAINT "fk_payment_transactions_payment"
        `);
    await queryRunner.query(`
            ALTER TABLE "payments" DROP CONSTRAINT "fk_payments_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "fk_order_items_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "fk_order_items_variant"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "fk_order_items_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_items" DROP CONSTRAINT "fk_order_items_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts" DROP CONSTRAINT "fk_order_discounts_coupon"
        `);
    await queryRunner.query(`
            ALTER TABLE "order_discounts" DROP CONSTRAINT "fk_order_discounts_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "message_logs" DROP CONSTRAINT "fk_message_logs_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions" DROP CONSTRAINT "fk_coupon_redemptions_order"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_coupon"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_ship_city"
        `);
    await queryRunner.query(`
            ALTER TABLE "orders" DROP CONSTRAINT "fk_orders_customer"
        `);
    await queryRunner.query(`
            ALTER TABLE "phone_risk_profiles" DROP CONSTRAINT "fk_phone_risk_profiles_status_set_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings" DROP COLUMN "cod_review_order_value"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_payment_transactions_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_payment_transactions_payment"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_payment_transactions_event"
        `);
    await queryRunner.query(`
            DROP TABLE "payment_transactions"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_payments_order_attempt"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_payments_succeeded"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_payments_provider_payment"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_payments_open"
        `);
    await queryRunner.query(`
            DROP TABLE "payments"
        `);
    await queryRunner.query(`
            DROP TABLE "order_number_counters"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_order_items_position"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_items_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_items_variant"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_items_image"
        `);
    await queryRunner.query(`
            DROP TABLE "order_items"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_discounts_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_order_discounts_coupon"
        `);
    await queryRunner.query(`
            DROP TABLE "order_discounts"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_orders_order_number"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_orders_tracking_token"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_payment_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_contact_phone"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_contact_email"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_placed_ip"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_ship_city"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_coupon"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_created_at"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_orders_reservation"
        `);
    await queryRunner.query(`
            DROP TABLE "orders"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_phone_risk_profiles_phone"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_phone_risk_profiles_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_phone_risk_profiles_set_by"
        `);
    await queryRunner.query(`
            DROP TABLE "phone_risk_profiles"
        `);
  }
}
