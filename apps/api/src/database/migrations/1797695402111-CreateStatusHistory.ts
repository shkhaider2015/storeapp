import { MigrationInterface, QueryRunner } from 'typeorm';
import { appRole } from '../migration-helpers';

export class CreateStatusHistory1797695402111 implements MigrationInterface {
  name = 'CreateStatusHistory1797695402111';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "status_history" (
                "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                "entity_type" text NOT NULL,
                "entity_id" uuid NOT NULL,
                "order_id" uuid,
                "field" text NOT NULL,
                "from_status" text,
                "to_status" text NOT NULL,
                "event" text NOT NULL,
                "actor_type" text NOT NULL,
                "actor_id" uuid,
                "reason_code" text,
                "note" text,
                "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_status_history_actor_type" CHECK (
                    "actor_type" IN ('STAFF', 'CUSTOMER', 'SYSTEM', 'WEBHOOK', 'JOB')
                ),
                CONSTRAINT "ck_status_history_field" CHECK ("field" IN ('status', 'payment_status')),
                CONSTRAINT "ck_status_history_entity_type" CHECK (
                    "entity_type" IN (
                        'ORDER',
                        'PAYMENT',
                        'SHIPMENT',
                        'RETURN',
                        'FULFILLMENT_TASK',
                        'REFUND'
                    )
                ),
                CONSTRAINT "pk_status_history" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_status_history_entity" ON "status_history" ("entity_type", "entity_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_status_history_order" ON "status_history" ("order_id", "created_at")
        `);

    // --- Hand-written: append-only enforcement (CLAUDE.md rule 15, docs/02 §16) ---
    // Shared trigger function for every append-only table.
    await queryRunner.query(`
            CREATE FUNCTION forbid_modification() RETURNS trigger
            LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'Table % is append-only: % is not allowed', TG_TABLE_NAME, TG_OP
                    USING ERRCODE = 'insufficient_privilege';
            END;
            $$
        `);
    await queryRunner.query(`
            CREATE TRIGGER "trg_status_history_append_only"
            BEFORE UPDATE OR DELETE ON "status_history"
            FOR EACH ROW EXECUTE FUNCTION forbid_modification()
        `);
    await queryRunner.query(`
            CREATE TRIGGER "trg_status_history_no_truncate"
            BEFORE TRUNCATE ON "status_history"
            FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()
        `);
    const app = appRole(queryRunner);
    await queryRunner.query(`REVOKE UPDATE, DELETE, TRUNCATE ON "status_history" FROM ${app}`);
    // The app role must not touch migration bookkeeping.
    await queryRunner.query(`REVOKE ALL ON "migrations" FROM ${app}`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TRIGGER "trg_status_history_no_truncate" ON "status_history"`);
    await queryRunner.query(`DROP TRIGGER "trg_status_history_append_only" ON "status_history"`);
    await queryRunner.query(`DROP FUNCTION forbid_modification()`);
    await queryRunner.query(`
            DROP INDEX "public"."ix_status_history_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_status_history_entity"
        `);
    await queryRunner.query(`
            DROP TABLE "status_history"
        `);
  }
}
