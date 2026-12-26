import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Fulfillment (Phase 13): picking, verifying and packing tasks with their checklists and
 * issues, and courier bookings (docs/02-data-model.md §11, §12).
 */
export class AddFulfillmentAndShipments1798318255804 implements MigrationInterface {
  name = 'AddFulfillmentAndShipments1798318255804';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "shipment_packages" (
                "shipment_id" uuid NOT NULL,
                "package_no" smallint NOT NULL,
                "weight_grams" integer NOT NULL,
                "length_cm" integer NOT NULL,
                "width_cm" integer NOT NULL,
                "height_cm" integer NOT NULL,
                CONSTRAINT "ck_shipment_packages_size" CHECK (
                    "package_no" >= 1
                    AND "weight_grams" > 0
                    AND "length_cm" > 0
                    AND "width_cm" > 0
                    AND "height_cm" > 0
                ),
                CONSTRAINT "pk_shipment_packages" PRIMARY KEY ("shipment_id", "package_no")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "shipments" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "courier_id" uuid NOT NULL,
                "direction" text NOT NULL,
                "status" text NOT NULL,
                "tracking_number" text,
                "courier_reference" text,
                "cod_amount" bigint NOT NULL,
                "declared_value" bigint NOT NULL,
                "booking_request" jsonb,
                "booking_response" jsonb,
                "booked_at" TIMESTAMP WITH TIME ZONE,
                "booked_by" uuid NOT NULL,
                "booking_attempts" integer NOT NULL DEFAULT '0',
                "last_booking_error" text,
                "label_file_key" text,
                "label_format" text,
                "label_revision" integer NOT NULL DEFAULT '1',
                "last_label_error" text,
                "cancelled_at" TIMESTAMP WITH TIME ZONE,
                "cancel_reason" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_shipments_tracking" CHECK (
                    "status" IN ('PENDING_BOOKING', 'BOOKING_FAILED', 'CANCELLED')
                    OR "tracking_number" IS NOT NULL
                ),
                CONSTRAINT "ck_shipments_amounts" CHECK (
                    "cod_amount" >= 0
                    AND "declared_value" >= 0
                ),
                CONSTRAINT "ck_shipments_status" CHECK (
                    "status" IN (
                        'PENDING_BOOKING',
                        'BOOKED',
                        'BOOKING_FAILED',
                        'HANDED_OVER',
                        'PICKED_UP',
                        'PICKUP_FAILED',
                        'IN_TRANSIT',
                        'OUT_FOR_DELIVERY',
                        'DELIVERED',
                        'DELIVERY_FAILED',
                        'REATTEMPT_REQUESTED',
                        'RTO_IN_TRANSIT',
                        'RETURNED_TO_ORIGIN',
                        'LOST',
                        'CANCELLED'
                    )
                ),
                CONSTRAINT "ck_shipments_direction" CHECK ("direction" IN ('FORWARD', 'REVERSE')),
                CONSTRAINT "pk_shipments" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_shipments_booked_by" ON "shipments" ("booked_by", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_shipments_status" ON "shipments" ("status", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_shipments_order" ON "shipments" ("order_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_shipments_tracking" ON "shipments" ("courier_id", "tracking_number")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_shipments_active" ON "shipments" ("order_id")
            WHERE "direction" = 'FORWARD'
                AND "status" NOT IN ('CANCELLED', 'BOOKING_FAILED')
        `);
    await queryRunner.query(`
            CREATE TABLE "fulfillment_tasks" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "stage" text NOT NULL,
                "round" smallint NOT NULL,
                "status" text NOT NULL,
                "assigned_to" uuid,
                "claimed_at" TIMESTAMP WITH TIME ZONE,
                "completed_at" TIMESTAMP WITH TIME ZONE,
                "completed_by" uuid,
                "mismatch_task_id" uuid,
                "result_note" text,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_fulfillment_tasks_round" CHECK ("round" >= 1),
                CONSTRAINT "ck_fulfillment_tasks_status" CHECK (
                    "status" IN (
                        'WAITING',
                        'CLAIMED',
                        'DONE',
                        'REJECTED',
                        'BLOCKED',
                        'CANCELLED'
                    )
                ),
                CONSTRAINT "ck_fulfillment_tasks_stage" CHECK ("stage" IN ('PICK', 'VERIFY', 'PACK')),
                CONSTRAINT "pk_fulfillment_tasks" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_tasks_mismatch" ON "fulfillment_tasks" ("mismatch_task_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_tasks_completed_by" ON "fulfillment_tasks" ("completed_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_tasks_assigned_to" ON "fulfillment_tasks" ("assigned_to", "status")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_tasks_queue" ON "fulfillment_tasks" ("stage", "status", "created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_fulfillment_tasks_round" ON "fulfillment_tasks" ("order_id", "stage", "round")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_fulfillment_tasks_active" ON "fulfillment_tasks" ("order_id")
            WHERE "status" IN ('WAITING', 'CLAIMED', 'BLOCKED')
        `);
    await queryRunner.query(`
            CREATE TABLE "fulfillment_issues" (
                "id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "task_id" uuid NOT NULL,
                "order_item_id" uuid NOT NULL,
                "type" text NOT NULL,
                "quantity" integer NOT NULL,
                "note" text,
                "reported_by" uuid NOT NULL,
                "status" text NOT NULL,
                "resolution" text,
                "resolution_note" text,
                "resolved_by" uuid,
                "resolved_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_fulfillment_issues_resolved" CHECK (
                    "status" = 'OPEN'
                    OR (
                        "resolved_at" IS NOT NULL
                        AND "resolution" IS NOT NULL
                        AND "resolution" <> 'WAIT_FOR_RESTOCK'
                    )
                ),
                CONSTRAINT "ck_fulfillment_issues_quantity" CHECK ("quantity" > 0),
                CONSTRAINT "ck_fulfillment_issues_resolution" CHECK (
                    "resolution" IN (
                        'FOUND',
                        'SUBSTITUTED',
                        'LINE_CANCELLED',
                        'WAIT_FOR_RESTOCK',
                        'ORDER_CANCELLED',
                        'REPLACED_FROM_STOCK'
                    )
                ),
                CONSTRAINT "ck_fulfillment_issues_status" CHECK ("status" IN ('OPEN', 'RESOLVED')),
                CONSTRAINT "ck_fulfillment_issues_type" CHECK ("type" IN ('OUT_OF_STOCK', 'DAMAGED')),
                CONSTRAINT "pk_fulfillment_issues" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_issues_resolved_by" ON "fulfillment_issues" ("resolved_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_issues_reported_by" ON "fulfillment_issues" ("reported_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_issues_order_item" ON "fulfillment_issues" ("order_item_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_issues_task" ON "fulfillment_issues" ("task_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_issues_order" ON "fulfillment_issues" ("order_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_fulfillment_issues_open" ON "fulfillment_issues" ("order_id")
            WHERE "status" = 'OPEN'
        `);
    await queryRunner.query(`
            CREATE TABLE "fulfillment_task_items" (
                "id" uuid NOT NULL,
                "task_id" uuid NOT NULL,
                "order_item_id" uuid NOT NULL,
                "quantity_expected" integer NOT NULL,
                "quantity_checked" integer NOT NULL DEFAULT '0',
                "checked_at" TIMESTAMP WITH TIME ZONE,
                "checked_by" uuid,
                "scanned_value" text,
                "issue" text,
                "issue_note" text,
                CONSTRAINT "ck_fulfillment_task_items_issue" CHECK (
                    "issue" IN (
                        'OUT_OF_STOCK',
                        'DAMAGED',
                        'MISMATCH_WRONG_ITEM',
                        'MISMATCH_QTY',
                        'MISSING'
                    )
                ),
                CONSTRAINT "ck_fulfillment_task_items_quantity" CHECK (
                    "quantity_expected" > 0
                    AND "quantity_checked" BETWEEN 0 AND "quantity_expected"
                ),
                CONSTRAINT "pk_fulfillment_task_items" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_task_items_checked_by" ON "fulfillment_task_items" ("checked_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_fulfillment_task_items_order_item" ON "fulfillment_task_items" ("order_item_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_fulfillment_task_items" ON "fulfillment_task_items" ("task_id", "order_item_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "shipment_packages"
            ADD CONSTRAINT "fk_shipment_packages_shipment" FOREIGN KEY ("shipment_id") REFERENCES "shipments"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "shipments"
            ADD CONSTRAINT "fk_shipments_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "shipments"
            ADD CONSTRAINT "fk_shipments_courier" FOREIGN KEY ("courier_id") REFERENCES "couriers"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "shipments"
            ADD CONSTRAINT "fk_shipments_booked_by" FOREIGN KEY ("booked_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_tasks"
            ADD CONSTRAINT "fk_fulfillment_tasks_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_tasks"
            ADD CONSTRAINT "fk_fulfillment_tasks_assigned_to" FOREIGN KEY ("assigned_to") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_tasks"
            ADD CONSTRAINT "fk_fulfillment_tasks_completed_by" FOREIGN KEY ("completed_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_tasks"
            ADD CONSTRAINT "fk_fulfillment_tasks_mismatch" FOREIGN KEY ("mismatch_task_id") REFERENCES "fulfillment_tasks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_issues"
            ADD CONSTRAINT "fk_fulfillment_issues_order" FOREIGN KEY ("order_id") REFERENCES "orders"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_issues"
            ADD CONSTRAINT "fk_fulfillment_issues_task" FOREIGN KEY ("task_id") REFERENCES "fulfillment_tasks"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_issues"
            ADD CONSTRAINT "fk_fulfillment_issues_order_item" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_issues"
            ADD CONSTRAINT "fk_fulfillment_issues_reported_by" FOREIGN KEY ("reported_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_issues"
            ADD CONSTRAINT "fk_fulfillment_issues_resolved_by" FOREIGN KEY ("resolved_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_task_items"
            ADD CONSTRAINT "fk_fulfillment_task_items_task" FOREIGN KEY ("task_id") REFERENCES "fulfillment_tasks"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_task_items"
            ADD CONSTRAINT "fk_fulfillment_task_items_order_item" FOREIGN KEY ("order_item_id") REFERENCES "order_items"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "fulfillment_task_items"
            ADD CONSTRAINT "fk_fulfillment_task_items_checked_by" FOREIGN KEY ("checked_by") REFERENCES "staff_users"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // Orders confirmed before this migration wait for a picker too. Orders on hold get their
    // task when they are released.
    await queryRunner.query(`
            INSERT INTO "fulfillment_tasks" ("id", "order_id", "stage", "round", "status", "created_at")
            SELECT gen_random_uuid(), "id", 'PICK', 1, 'WAITING', COALESCE("confirmed_at", now())
            FROM "orders"
            WHERE "status" = 'CONFIRMED'
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE "fulfillment_task_items"`);
    await queryRunner.query(`DROP TABLE "fulfillment_issues"`);
    await queryRunner.query(`DROP TABLE "fulfillment_tasks"`);
    await queryRunner.query(`DROP TABLE "shipment_packages"`);
    await queryRunner.query(`DROP TABLE "shipments"`);
  }
}
