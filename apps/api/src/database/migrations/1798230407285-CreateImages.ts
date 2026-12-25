import { MigrationInterface, QueryRunner } from 'typeorm';

const STATUS_ENTITY_TYPES_BEFORE = `'ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND', 'STAFF_USER', 'CATEGORY'`;

/**
 * Uploaded images (docs/02-data-model.md §3), the category image, foreign keys for the
 * store settings' logos, and IMAGE status history.
 */
export class CreateImages1798230407285 implements MigrationInterface {
  name = 'CreateImages1798230407285';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "images" (
                "id" uuid NOT NULL,
                "purpose" text NOT NULL,
                "original_key" text NOT NULL,
                "mime" text NOT NULL,
                "bytes" integer NOT NULL,
                "width" integer NOT NULL,
                "height" integer NOT NULL,
                "status" text NOT NULL,
                "renditions" jsonb NOT NULL DEFAULT '{}',
                "blur_data_url" text,
                "alt_en" text,
                "alt_ur" text,
                "created_by" uuid,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_images_ready" CHECK (
                    "status" <> 'READY'
                    OR "blur_data_url" IS NOT NULL
                ),
                CONSTRAINT "ck_images_size" CHECK (
                    "bytes" > 0
                    AND "width" > 0
                    AND "height" > 0
                ),
                CONSTRAINT "ck_images_status" CHECK (
                    "status" IN ('PENDING', 'PROCESSING', 'READY', 'FAILED')
                ),
                CONSTRAINT "ck_images_mime" CHECK (
                    "mime" IN ('image/jpeg', 'image/png', 'image/webp')
                ),
                CONSTRAINT "ck_images_purpose" CHECK (
                    "purpose" IN (
                        'CATALOG',
                        'CATEGORY',
                        'BANNER',
                        'BRAND',
                        'RETURN_EVIDENCE'
                    )
                ),
                CONSTRAINT "pk_images" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_images_deleted_at" ON "images" ("deleted_at")
            WHERE "deleted_at" IS NOT NULL
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_images_created_at" ON "images" ("created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_images_created_by" ON "images" ("created_by")
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD "image_id" uuid
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_store_settings_favicon_image" ON "store_settings" ("favicon_image_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_store_settings_logo_dark_image" ON "store_settings" ("logo_dark_image_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_store_settings_logo_image" ON "store_settings" ("logo_image_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_categories_image" ON "categories" ("image_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "images"
            ADD CONSTRAINT "fk_images_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    // There were no images before this migration, so any id saved here points at nothing.
    await queryRunner.query(`
            UPDATE "store_settings" SET "logo_image_id" = NULL, "logo_dark_image_id" = NULL, "favicon_image_id" = NULL
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings"
            ADD CONSTRAINT "fk_store_settings_logo_image" FOREIGN KEY ("logo_image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings"
            ADD CONSTRAINT "fk_store_settings_logo_dark_image" FOREIGN KEY ("logo_dark_image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings"
            ADD CONSTRAINT "fk_store_settings_favicon_image" FOREIGN KEY ("favicon_image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD CONSTRAINT "fk_categories_image" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // --- Hand-written: image processing goes through the state machine (rule 6) ---
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE}, 'IMAGE'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOT VALID: status_history is append-only, so IMAGE rows written since stay.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE})) NOT VALID
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP CONSTRAINT "fk_categories_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings" DROP CONSTRAINT "fk_store_settings_favicon_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings" DROP CONSTRAINT "fk_store_settings_logo_dark_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings" DROP CONSTRAINT "fk_store_settings_logo_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "images" DROP CONSTRAINT "fk_images_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_categories_image"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_store_settings_logo_image"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_store_settings_logo_dark_image"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_store_settings_favicon_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP COLUMN "image_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_images_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_images_created_at"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_images_deleted_at"
        `);
    await queryRunner.query(`
            DROP TABLE "images"
        `);
  }
}
