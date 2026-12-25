import { MigrationInterface, QueryRunner } from 'typeorm';
import { appRole } from '../migration-helpers';

const STATUS_ENTITY_TYPES_BEFORE = `'ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND', 'STAFF_USER', 'CATEGORY', 'IMAGE'`;

/**
 * Products, variants and the stock ledger (docs/02-data-model.md §4 and §5), and status
 * history for products and variants.
 */
export class CreateProductsAndInventory1798232890817 implements MigrationInterface {
  name = 'CreateProductsAndInventory1798232890817';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "products" (
                "id" uuid NOT NULL,
                "slug" text NOT NULL,
                "primary_category_id" uuid NOT NULL,
                "name_en" text NOT NULL,
                "name_ur" text,
                "short_description_en" text,
                "short_description_ur" text,
                "description_en" text,
                "description_ur" text,
                "seo_title_en" text,
                "seo_title_ur" text,
                "seo_description_en" text,
                "seo_description_ur" text,
                "status" text NOT NULL,
                "urdu_complete" boolean NOT NULL DEFAULT false,
                "published_at" TIMESTAMP WITH TIME ZONE,
                "is_featured" boolean NOT NULL DEFAULT false,
                "is_returnable" boolean,
                "min_price" bigint,
                "max_price" bigint,
                "has_stock" boolean NOT NULL DEFAULT false,
                "created_by" uuid,
                "updated_by" uuid,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_products_published" CHECK (
                    "status" <> 'PUBLISHED'
                    OR (
                        "name_ur" IS NOT NULL
                        AND "published_at" IS NOT NULL
                    )
                ),
                CONSTRAINT "ck_products_status" CHECK ("status" IN ('DRAFT', 'PUBLISHED', 'ARCHIVED')),
                CONSTRAINT "pk_products" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_updated_by" ON "products" ("updated_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_created_by" ON "products" ("created_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_min_price" ON "products" ("min_price")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_category_status" ON "products" ("primary_category_id", "status")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_products_status_published" ON "products" ("status", "published_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_products_slug" ON "products" ("slug")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "product_categories" (
                "product_id" uuid NOT NULL,
                "category_id" uuid NOT NULL,
                CONSTRAINT "pk_product_categories" PRIMARY KEY ("product_id", "category_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_categories_category" ON "product_categories" ("category_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "product_images" (
                "product_id" uuid NOT NULL,
                "image_id" uuid NOT NULL,
                "sort_order" integer NOT NULL DEFAULT '0',
                CONSTRAINT "pk_product_images" PRIMARY KEY ("product_id", "image_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_images_image" ON "product_images" ("image_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "product_specifications" (
                "id" uuid NOT NULL,
                "product_id" uuid NOT NULL,
                "attribute_id" uuid NOT NULL,
                "attribute_value_id" uuid,
                "text_en" text,
                "text_ur" text,
                "number_value" numeric(12, 3),
                CONSTRAINT "ck_product_specifications_text" CHECK (
                    "text_ur" IS NULL
                    OR "text_en" IS NOT NULL
                ),
                CONSTRAINT "ck_product_specifications_one_kind" CHECK (
                    num_nonnulls("attribute_value_id", "text_en", "number_value") = 1
                ),
                CONSTRAINT "pk_product_specifications" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_specifications_attribute_value" ON "product_specifications" ("attribute_value_id", "product_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_specifications_attribute" ON "product_specifications" ("attribute_id")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_product_specifications_single" ON "product_specifications" ("product_id", "attribute_id")
            WHERE "attribute_value_id" IS NULL
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_product_specifications_value" ON "product_specifications" (
                "product_id",
                "attribute_id",
                "attribute_value_id"
            )
            WHERE "attribute_value_id" IS NOT NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "product_variant_axes" (
                "product_id" uuid NOT NULL,
                "attribute_id" uuid NOT NULL,
                "sort_order" integer NOT NULL DEFAULT '0',
                CONSTRAINT "pk_product_variant_axes" PRIMARY KEY ("product_id", "attribute_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_variant_axes_attribute" ON "product_variant_axes" ("attribute_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "product_variants" (
                "id" uuid NOT NULL,
                "product_id" uuid NOT NULL,
                "sku" text NOT NULL,
                "barcode" text,
                "combination_key" text NOT NULL,
                "price" bigint NOT NULL,
                "compare_at_price" bigint,
                "stock" integer NOT NULL DEFAULT '0',
                "low_stock_threshold" integer,
                "weight_grams" integer,
                "status" text NOT NULL,
                "position" integer NOT NULL DEFAULT '0',
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_product_variants_low_stock" CHECK ("low_stock_threshold" >= 0),
                CONSTRAINT "ck_product_variants_weight" CHECK ("weight_grams" > 0),
                CONSTRAINT "ck_product_variants_compare_at" CHECK ("compare_at_price" > "price"),
                CONSTRAINT "ck_product_variants_price" CHECK ("price" > 0),
                CONSTRAINT "ck_product_variants_stock" CHECK ("stock" >= 0),
                CONSTRAINT "ck_product_variants_status" CHECK ("status" IN ('ACTIVE', 'DISABLED')),
                CONSTRAINT "pk_product_variants" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_variants_active_stock" ON "product_variants" ("stock")
            WHERE "status" = 'ACTIVE'
                AND "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_product_variants_product" ON "product_variants" ("product_id", "position")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_product_variants_combination" ON "product_variants" ("product_id", "combination_key")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_product_variants_barcode" ON "product_variants" ("barcode")
            WHERE "deleted_at" IS NULL
                AND "barcode" IS NOT NULL
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_product_variants_sku" ON "product_variants" ("sku")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "variant_attribute_values" (
                "variant_id" uuid NOT NULL,
                "attribute_id" uuid NOT NULL,
                "attribute_value_id" uuid NOT NULL,
                CONSTRAINT "pk_variant_attribute_values" PRIMARY KEY ("variant_id", "attribute_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_variant_attribute_values_attribute" ON "variant_attribute_values" ("attribute_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_variant_attribute_values_value" ON "variant_attribute_values" ("attribute_value_id", "variant_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "variant_images" (
                "variant_id" uuid NOT NULL,
                "image_id" uuid NOT NULL,
                "sort_order" integer NOT NULL DEFAULT '0',
                CONSTRAINT "pk_variant_images" PRIMARY KEY ("variant_id", "image_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_variant_images_image" ON "variant_images" ("image_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "inventory_movements" (
                "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                "variant_id" uuid NOT NULL,
                "type" text NOT NULL,
                "quantity_delta" integer NOT NULL,
                "stock_after" integer NOT NULL,
                "reason" text,
                "reference_type" text,
                "reference_id" uuid,
                "actor_type" text NOT NULL,
                "actor_id" uuid,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_inventory_movements_actor_type" CHECK (
                    "actor_type" IN ('STAFF', 'CUSTOMER', 'SYSTEM', 'WEBHOOK', 'JOB')
                ),
                CONSTRAINT "ck_inventory_movements_reference" CHECK (
                    ("reference_type" IS NULL) = ("reference_id" IS NULL)
                    AND "reference_type" IN ('ORDER', 'RETURN', 'IMPORT_JOB')
                ),
                CONSTRAINT "ck_inventory_movements_reason" CHECK (
                    "type" NOT IN ('MANUAL_ADJUSTMENT', 'DAMAGED_WRITE_OFF')
                    OR "reason" IS NOT NULL
                ),
                CONSTRAINT "ck_inventory_movements_stock_after" CHECK ("stock_after" >= 0),
                CONSTRAINT "ck_inventory_movements_delta" CHECK ("quantity_delta" <> 0),
                CONSTRAINT "ck_inventory_movements_type" CHECK (
                    "type" IN (
                        'INITIAL',
                        'IMPORT',
                        'SALE',
                        'CANCELLATION_RELEASE',
                        'ORDER_EDIT',
                        'RETURN_RESTOCK',
                        'DAMAGED_WRITE_OFF',
                        'MANUAL_ADJUSTMENT',
                        'EXCHANGE_OUT'
                    )
                ),
                CONSTRAINT "pk_inventory_movements" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_inventory_movements_reference" ON "inventory_movements" ("reference_type", "reference_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_inventory_movements_variant" ON "inventory_movements" ("variant_id", "id")
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "fk_products_primary_category" FOREIGN KEY ("primary_category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "fk_products_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "products"
            ADD CONSTRAINT "fk_products_updated_by" FOREIGN KEY ("updated_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_categories"
            ADD CONSTRAINT "fk_product_categories_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_categories"
            ADD CONSTRAINT "fk_product_categories_category" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD CONSTRAINT "fk_product_images_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images"
            ADD CONSTRAINT "fk_product_images_image" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications"
            ADD CONSTRAINT "fk_product_specifications_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications"
            ADD CONSTRAINT "fk_product_specifications_attribute" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications"
            ADD CONSTRAINT "fk_product_specifications_value" FOREIGN KEY ("attribute_value_id") REFERENCES "attribute_values"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variant_axes"
            ADD CONSTRAINT "fk_product_variant_axes_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variant_axes"
            ADD CONSTRAINT "fk_product_variant_axes_attribute" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variants"
            ADD CONSTRAINT "fk_product_variants_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values"
            ADD CONSTRAINT "fk_variant_attribute_values_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values"
            ADD CONSTRAINT "fk_variant_attribute_values_attribute" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values"
            ADD CONSTRAINT "fk_variant_attribute_values_value" FOREIGN KEY ("attribute_value_id") REFERENCES "attribute_values"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_images"
            ADD CONSTRAINT "fk_variant_images_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_images"
            ADD CONSTRAINT "fk_variant_images_image" FOREIGN KEY ("image_id") REFERENCES "images"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "inventory_movements"
            ADD CONSTRAINT "fk_inventory_movements_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // --- Hand-written: the stock ledger is append-only (docs/02-data-model.md §5) ---
    await queryRunner.query(`
            CREATE TRIGGER "trg_inventory_movements_append_only"
            BEFORE UPDATE OR DELETE ON "inventory_movements"
            FOR EACH ROW EXECUTE FUNCTION forbid_modification()
        `);
    await queryRunner.query(`
            CREATE TRIGGER "trg_inventory_movements_no_truncate"
            BEFORE TRUNCATE ON "inventory_movements"
            FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()
        `);
    await queryRunner.query(
      `REVOKE UPDATE, DELETE, TRUNCATE ON "inventory_movements" FROM ${appRole(queryRunner)}`,
    );

    // --- Hand-written: publishing goes through the state machine (rule 6) ---
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE}, 'PRODUCT', 'PRODUCT_VARIANT'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOT VALID: status_history is append-only, so product rows written since stay.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE})) NOT VALID
        `);
    await queryRunner.query(`
            ALTER TABLE "inventory_movements" DROP CONSTRAINT "fk_inventory_movements_variant"
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_images" DROP CONSTRAINT "fk_variant_images_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_images" DROP CONSTRAINT "fk_variant_images_variant"
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values" DROP CONSTRAINT "fk_variant_attribute_values_value"
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values" DROP CONSTRAINT "fk_variant_attribute_values_attribute"
        `);
    await queryRunner.query(`
            ALTER TABLE "variant_attribute_values" DROP CONSTRAINT "fk_variant_attribute_values_variant"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variants" DROP CONSTRAINT "fk_product_variants_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variant_axes" DROP CONSTRAINT "fk_product_variant_axes_attribute"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_variant_axes" DROP CONSTRAINT "fk_product_variant_axes_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications" DROP CONSTRAINT "fk_product_specifications_value"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications" DROP CONSTRAINT "fk_product_specifications_attribute"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_specifications" DROP CONSTRAINT "fk_product_specifications_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP CONSTRAINT "fk_product_images_image"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_images" DROP CONSTRAINT "fk_product_images_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_categories" DROP CONSTRAINT "fk_product_categories_category"
        `);
    await queryRunner.query(`
            ALTER TABLE "product_categories" DROP CONSTRAINT "fk_product_categories_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "fk_products_updated_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "fk_products_created_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "products" DROP CONSTRAINT "fk_products_primary_category"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_inventory_movements_variant"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_inventory_movements_reference"
        `);
    await queryRunner.query(`
            DROP TABLE "inventory_movements"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_variant_images_image"
        `);
    await queryRunner.query(`
            DROP TABLE "variant_images"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_variant_attribute_values_value"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_variant_attribute_values_attribute"
        `);
    await queryRunner.query(`
            DROP TABLE "variant_attribute_values"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_product_variants_sku"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_product_variants_barcode"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_product_variants_combination"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_variants_product"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_variants_active_stock"
        `);
    await queryRunner.query(`
            DROP TABLE "product_variants"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_variant_axes_attribute"
        `);
    await queryRunner.query(`
            DROP TABLE "product_variant_axes"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_product_specifications_value"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_product_specifications_single"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_specifications_attribute"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_specifications_attribute_value"
        `);
    await queryRunner.query(`
            DROP TABLE "product_specifications"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_images_image"
        `);
    await queryRunner.query(`
            DROP TABLE "product_images"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_product_categories_category"
        `);
    await queryRunner.query(`
            DROP TABLE "product_categories"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_products_slug"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_products_status_published"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_products_category_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_products_min_price"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_products_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_products_updated_by"
        `);
    await queryRunner.query(`
            DROP TABLE "products"
        `);
  }
}
