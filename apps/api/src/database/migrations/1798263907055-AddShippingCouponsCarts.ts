import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * Shipping zones for cities, coupons with their scope and redemptions, and customers' carts
 * (docs/02-data-model.md §7, §8, §14). `coupon_redemptions.order_id` gets its foreign key
 * with the `orders` table.
 */
export class AddShippingCouponsCarts1798263907055 implements MigrationInterface {
  name = 'AddShippingCouponsCarts1798263907055';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "shipping_zones" (
                "id" uuid NOT NULL,
                "name" citext NOT NULL,
                "fee" bigint NOT NULL,
                "free_shipping_threshold" bigint,
                "is_active" boolean NOT NULL DEFAULT true,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_shipping_zones_free_threshold" CHECK ("free_shipping_threshold" >= 0),
                CONSTRAINT "ck_shipping_zones_fee" CHECK ("fee" >= 0),
                CONSTRAINT "pk_shipping_zones" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_shipping_zones_name" ON "shipping_zones" ("name")
        `);
    await queryRunner.query(`
            CREATE TABLE "carts" (
                "id" uuid NOT NULL,
                "customer_id" uuid NOT NULL,
                "coupon_code" text,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_carts" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_carts_customer" ON "carts" ("customer_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "cart_items" (
                "cart_id" uuid NOT NULL,
                "variant_id" uuid NOT NULL,
                "quantity" integer NOT NULL,
                "added_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_cart_items_quantity" CHECK ("quantity" > 0),
                CONSTRAINT "pk_cart_items" PRIMARY KEY ("cart_id", "variant_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_cart_items_variant" ON "cart_items" ("variant_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "coupons" (
                "id" uuid NOT NULL,
                "code" citext NOT NULL,
                "description" text,
                "type" text NOT NULL,
                "value" bigint NOT NULL,
                "max_discount" bigint,
                "min_order_value" bigint,
                "starts_at" TIMESTAMP WITH TIME ZONE,
                "ends_at" TIMESTAMP WITH TIME ZONE,
                "usage_limit_total" integer,
                "usage_limit_per_customer" integer,
                "times_used" integer NOT NULL DEFAULT '0',
                "scope" text NOT NULL,
                "exclude_sale_items" boolean NOT NULL DEFAULT false,
                "payment_method_restriction" text NOT NULL DEFAULT 'ANY',
                "is_active" boolean NOT NULL DEFAULT true,
                "created_by" uuid,
                "updated_by" uuid,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "deleted_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_coupons_times_used" CHECK ("times_used" >= 0),
                CONSTRAINT "ck_coupons_usage_limits" CHECK (
                    "usage_limit_total" > 0
                    AND "usage_limit_per_customer" > 0
                ),
                CONSTRAINT "ck_coupons_dates" CHECK ("ends_at" > "starts_at"),
                CONSTRAINT "ck_coupons_min_order_value" CHECK ("min_order_value" > 0),
                CONSTRAINT "ck_coupons_max_discount" CHECK (
                    "max_discount" IS NULL
                    OR (
                        "type" = 'PERCENTAGE'
                        AND "max_discount" > 0
                    )
                ),
                CONSTRAINT "ck_coupons_value" CHECK (
                    CASE
                        "type"
                        WHEN 'PERCENTAGE' THEN "value" BETWEEN 1 AND 10000
                        WHEN 'FIXED' THEN "value" > 0
                        ELSE "value" = 0
                    END
                ),
                CONSTRAINT "ck_coupons_payment_method" CHECK (
                    "payment_method_restriction" IN ('ANY', 'ONLINE', 'COD')
                ),
                CONSTRAINT "ck_coupons_scope" CHECK ("scope" IN ('ALL', 'CATEGORIES', 'PRODUCTS')),
                CONSTRAINT "ck_coupons_type" CHECK (
                    "type" IN ('PERCENTAGE', 'FIXED', 'FREE_SHIPPING')
                ),
                CONSTRAINT "pk_coupons" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupons_updated_by" ON "coupons" ("updated_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupons_created_by" ON "coupons" ("created_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupons_created_at" ON "coupons" ("created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_coupons_code" ON "coupons" ("code")
            WHERE "deleted_at" IS NULL
        `);
    await queryRunner.query(`
            CREATE TABLE "coupon_categories" (
                "coupon_id" uuid NOT NULL,
                "category_id" uuid NOT NULL,
                CONSTRAINT "pk_coupon_categories" PRIMARY KEY ("coupon_id", "category_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupon_categories_category" ON "coupon_categories" ("category_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "coupon_products" (
                "coupon_id" uuid NOT NULL,
                "product_id" uuid NOT NULL,
                CONSTRAINT "pk_coupon_products" PRIMARY KEY ("coupon_id", "product_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupon_products_product" ON "coupon_products" ("product_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "coupon_redemptions" (
                "id" uuid NOT NULL,
                "coupon_id" uuid NOT NULL,
                "order_id" uuid NOT NULL,
                "customer_id" uuid,
                "phone_e164" text NOT NULL,
                "discount_amount" bigint NOT NULL,
                "status" text NOT NULL DEFAULT 'ACTIVE',
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "reversed_at" TIMESTAMP WITH TIME ZONE,
                CONSTRAINT "ck_coupon_redemptions_amount" CHECK ("discount_amount" >= 0),
                CONSTRAINT "ck_coupon_redemptions_reversed" CHECK (
                    ("status" = 'REVERSED') = ("reversed_at" IS NOT NULL)
                ),
                CONSTRAINT "ck_coupon_redemptions_status" CHECK ("status" IN ('ACTIVE', 'REVERSED')),
                CONSTRAINT "pk_coupon_redemptions" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupon_redemptions_phone" ON "coupon_redemptions" ("phone_e164", "coupon_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupon_redemptions_customer" ON "coupon_redemptions" ("customer_id", "coupon_id")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_coupon_redemptions_coupon" ON "coupon_redemptions" ("coupon_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_coupon_redemptions_order" ON "coupon_redemptions" ("order_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "cities"
            ADD "shipping_zone_id" uuid
        `);
    await queryRunner.query(`
            ALTER TABLE "cities"
            ADD "version" integer NOT NULL DEFAULT '1'
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_cities_shipping_zone" ON "cities" ("shipping_zone_id")
        `);
    await queryRunner.query(`
            ALTER TABLE "carts"
            ADD CONSTRAINT "fk_carts_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items"
            ADD CONSTRAINT "fk_cart_items_cart" FOREIGN KEY ("cart_id") REFERENCES "carts"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items"
            ADD CONSTRAINT "fk_cart_items_variant" FOREIGN KEY ("variant_id") REFERENCES "product_variants"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupons"
            ADD CONSTRAINT "fk_coupons_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupons"
            ADD CONSTRAINT "fk_coupons_updated_by" FOREIGN KEY ("updated_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_categories"
            ADD CONSTRAINT "fk_coupon_categories_coupon" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_categories"
            ADD CONSTRAINT "fk_coupon_categories_category" FOREIGN KEY ("category_id") REFERENCES "categories"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_products"
            ADD CONSTRAINT "fk_coupon_products_coupon" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_products"
            ADD CONSTRAINT "fk_coupon_products_product" FOREIGN KEY ("product_id") REFERENCES "products"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions"
            ADD CONSTRAINT "fk_coupon_redemptions_coupon" FOREIGN KEY ("coupon_id") REFERENCES "coupons"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions"
            ADD CONSTRAINT "fk_coupon_redemptions_customer" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "cities"
            ADD CONSTRAINT "fk_cities_shipping_zone" FOREIGN KEY ("shipping_zone_id") REFERENCES "shipping_zones"("id") ON DELETE NO ACTION ON UPDATE NO ACTION
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            ALTER TABLE "cities" DROP CONSTRAINT "fk_cities_shipping_zone"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions" DROP CONSTRAINT "fk_coupon_redemptions_customer"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_redemptions" DROP CONSTRAINT "fk_coupon_redemptions_coupon"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_products" DROP CONSTRAINT "fk_coupon_products_product"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_products" DROP CONSTRAINT "fk_coupon_products_coupon"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_categories" DROP CONSTRAINT "fk_coupon_categories_category"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupon_categories" DROP CONSTRAINT "fk_coupon_categories_coupon"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupons" DROP CONSTRAINT "fk_coupons_updated_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "coupons" DROP CONSTRAINT "fk_coupons_created_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items" DROP CONSTRAINT "fk_cart_items_variant"
        `);
    await queryRunner.query(`
            ALTER TABLE "cart_items" DROP CONSTRAINT "fk_cart_items_cart"
        `);
    await queryRunner.query(`
            ALTER TABLE "carts" DROP CONSTRAINT "fk_carts_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_cities_shipping_zone"
        `);
    await queryRunner.query(`
            ALTER TABLE "cities" DROP COLUMN "version"
        `);
    await queryRunner.query(`
            ALTER TABLE "cities" DROP COLUMN "shipping_zone_id"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_coupon_redemptions_order"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupon_redemptions_coupon"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupon_redemptions_customer"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupon_redemptions_phone"
        `);
    await queryRunner.query(`
            DROP TABLE "coupon_redemptions"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupon_products_product"
        `);
    await queryRunner.query(`
            DROP TABLE "coupon_products"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupon_categories_category"
        `);
    await queryRunner.query(`
            DROP TABLE "coupon_categories"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_coupons_code"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupons_created_at"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupons_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_coupons_updated_by"
        `);
    await queryRunner.query(`
            DROP TABLE "coupons"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_cart_items_variant"
        `);
    await queryRunner.query(`
            DROP TABLE "cart_items"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_carts_customer"
        `);
    await queryRunner.query(`
            DROP TABLE "carts"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_shipping_zones_name"
        `);
    await queryRunner.query(`
            DROP TABLE "shipping_zones"
        `);
  }
}
