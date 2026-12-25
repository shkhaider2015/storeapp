import { MigrationInterface, QueryRunner } from 'typeorm';

const STATUS_ENTITY_TYPES_BEFORE = `'ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND', 'STAFF_USER'`;

/**
 * The category tree, attributes with their values, and category attribute assignment
 * (docs/02-data-model.md §4), plus CATEGORY status history.
 */
export class CreateCatalogStructure1798212580544 implements MigrationInterface {
  name = 'CreateCatalogStructure1798212580544';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Category paths. Trusted extension: the database owner may create it.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS ltree`);
    await queryRunner.query(`
            CREATE TABLE "attributes" (
                "id" uuid NOT NULL,
                "code" text NOT NULL,
                "name_en" text NOT NULL,
                "name_ur" text,
                "type" text NOT NULL,
                "unit" text,
                "filter_display" text NOT NULL,
                "sort_order" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT false,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_attributes_active_urdu" CHECK (
                    NOT "is_active"
                    OR "name_ur" IS NOT NULL
                ),
                CONSTRAINT "ck_attributes_unit" CHECK (
                    "unit" IS NULL
                    OR "type" = 'NUMBER'
                ),
                CONSTRAINT "ck_attributes_filter_display" CHECK (
                    "filter_display" IN ('CHECKBOX', 'SWATCH', 'RANGE', 'NONE')
                ),
                CONSTRAINT "ck_attributes_type" CHECK (
                    "type" IN ('SELECT', 'COLOR_SWATCH', 'TEXT', 'NUMBER')
                ),
                CONSTRAINT "pk_attributes" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_attributes_sort" ON "attributes" ("sort_order")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_attributes_code" ON "attributes" ("code")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "attribute_values" (
                "id" uuid NOT NULL,
                "attribute_id" uuid NOT NULL,
                "code" text NOT NULL,
                "label_en" text NOT NULL,
                "label_ur" text,
                "color_hex" text,
                "numeric_value" numeric(12, 3),
                "sort_order" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT false,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_attribute_values_active_urdu" CHECK (
                    NOT "is_active"
                    OR "label_ur" IS NOT NULL
                ),
                CONSTRAINT "ck_attribute_values_numeric" CHECK ("numeric_value" >= 0),
                CONSTRAINT "ck_attribute_values_color" CHECK ("color_hex" ~ '^#[0-9A-F]{6}$'),
                CONSTRAINT "pk_attribute_values" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_attribute_values_attribute" ON "attribute_values" ("attribute_id", "sort_order")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_attribute_values_code" ON "attribute_values" ("attribute_id", "code")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "categories" (
                "id" uuid NOT NULL,
                "parent_id" uuid,
                "path" ltree NOT NULL,
                "depth" smallint NOT NULL,
                "slug" text NOT NULL,
                "name_en" text NOT NULL,
                "name_ur" text,
                "description_en" text,
                "description_ur" text,
                "seo_title_en" text,
                "seo_title_ur" text,
                "seo_description_en" text,
                "seo_description_ur" text,
                "is_returnable" boolean,
                "sort_order" integer NOT NULL DEFAULT '0',
                "is_active" boolean NOT NULL DEFAULT true,
                "status" text NOT NULL,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_categories_published_urdu" CHECK (
                    "status" <> 'PUBLISHED'
                    OR "name_ur" IS NOT NULL
                ),
                CONSTRAINT "ck_categories_root_returnable" CHECK (
                    "parent_id" IS NOT NULL
                    OR "is_returnable" IS NOT NULL
                ),
                CONSTRAINT "ck_categories_root" CHECK (("parent_id" IS NULL) = ("depth" = 0)),
                CONSTRAINT "ck_categories_depth" CHECK ("depth" = nlevel("path") - 1),
                CONSTRAINT "ck_categories_status" CHECK ("status" IN ('DRAFT', 'PUBLISHED')),
                CONSTRAINT "pk_categories" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_categories_path" ON "categories" USING gist ("path")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_categories_parent" ON "categories" ("parent_id", "sort_order")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_categories_slug" ON "categories" ("slug")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "category_attributes" (
                "category_id" uuid NOT NULL,
                "attribute_id" uuid NOT NULL,
                "role" text NOT NULL,
                "is_required" boolean NOT NULL DEFAULT false,
                "is_filterable" boolean NOT NULL DEFAULT false,
                "sort_order" integer NOT NULL DEFAULT '0',
                CONSTRAINT "ck_category_attributes_role" CHECK ("role" IN ('VARIANT', 'SPECIFICATION')),
                CONSTRAINT "pk_category_attributes" PRIMARY KEY ("category_id", "attribute_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_category_attributes_attribute" ON "category_attributes" ("attribute_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "attribute_values"
            ADD CONSTRAINT "fk_attribute_values_attribute" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "categories"
            ADD CONSTRAINT "fk_categories_parent" FOREIGN KEY ("parent_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "category_attributes"
            ADD CONSTRAINT "fk_category_attributes_category" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "category_attributes"
            ADD CONSTRAINT "fk_category_attributes_attribute" FOREIGN KEY ("attribute_id") REFERENCES "attributes"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);

    // --- Hand-written: publishing goes through the state machine (rule 6) ---
    // TypeORM does not diff CHECK constraints.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE}, 'CATEGORY'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOT VALID: status_history is append-only, so CATEGORY rows written since stay.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE})) NOT VALID
        `);
    await queryRunner.query(`
            ALTER TABLE "category_attributes" DROP CONSTRAINT "fk_category_attributes_attribute"
        `);
    await queryRunner.query(`
            ALTER TABLE "category_attributes" DROP CONSTRAINT "fk_category_attributes_category"
        `);
    await queryRunner.query(`
            ALTER TABLE "categories" DROP CONSTRAINT "fk_categories_parent"
        `);
    await queryRunner.query(`
            ALTER TABLE "attribute_values" DROP CONSTRAINT "fk_attribute_values_attribute"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_category_attributes_attribute"
        `);
    await queryRunner.query(`
            DROP TABLE "category_attributes"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_categories_slug"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_categories_parent"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_categories_path"
        `);
    await queryRunner.query(`
            DROP TABLE "categories"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_attribute_values_code"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_attribute_values_attribute"
        `);
    await queryRunner.query(`
            DROP TABLE "attribute_values"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_attributes_code"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_attributes_sort"
        `);
    await queryRunner.query(`
            DROP TABLE "attributes"
        `);
    // ltree is left installed: other objects may use it.
  }
}
