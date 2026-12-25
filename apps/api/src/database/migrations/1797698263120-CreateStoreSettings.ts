import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateStoreSettings1797698263120 implements MigrationInterface {
  name = 'CreateStoreSettings1797698263120';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            CREATE TABLE "store_settings" (
                "id" smallint NOT NULL,
                "brand_name_en" text NOT NULL,
                "brand_name_ur" text NOT NULL,
                "logo_image_id" uuid,
                "logo_dark_image_id" uuid,
                "favicon_image_id" uuid,
                "currency_code" character(3) NOT NULL DEFAULT 'PKR',
                "currency_minor_units" smallint NOT NULL DEFAULT '2',
                "default_locale" text NOT NULL DEFAULT 'en',
                "contact_email" text,
                "contact_phone_e164" text,
                "whatsapp_e164" text,
                "address_en" text,
                "address_ur" text,
                "theme" jsonb NOT NULL,
                "social_links" jsonb NOT NULL DEFAULT '{}',
                "default_shipping_fee" bigint NOT NULL,
                "free_shipping_threshold" bigint,
                "cod_enabled" boolean NOT NULL DEFAULT true,
                "cod_fee" bigint NOT NULL DEFAULT '0',
                "cod_max_order_value" bigint,
                "cod_auto_cancel_hours" integer NOT NULL DEFAULT '72',
                "return_window_days" integer NOT NULL DEFAULT '7',
                "max_delivery_attempts" integer NOT NULL DEFAULT '3',
                "low_stock_default" integer NOT NULL DEFAULT '5',
                "stage_sla_minutes" jsonb NOT NULL DEFAULT '{}',
                "order_number_prefix" text NOT NULL DEFAULT 'ORD',
                "online_payment_window_minutes" integer NOT NULL DEFAULT '30',
                "checkout_reservation_minutes" integer NOT NULL DEFAULT '15',
                "ga4_measurement_id" text,
                "meta_pixel_id" text,
                "version" integer NOT NULL,
                "updated_by" uuid,
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_store_settings_counts" CHECK (
                    "cod_auto_cancel_hours" > 0
                    AND "return_window_days" >= 0
                    AND "max_delivery_attempts" > 0
                    AND "low_stock_default" >= 0
                    AND "online_payment_window_minutes" > 0
                    AND "checkout_reservation_minutes" > 0
                ),
                CONSTRAINT "ck_store_settings_money" CHECK (
                    "default_shipping_fee" >= 0
                    AND "cod_fee" >= 0
                    AND (
                        "free_shipping_threshold" IS NULL
                        OR "free_shipping_threshold" >= 0
                    )
                    AND (
                        "cod_max_order_value" IS NULL
                        OR "cod_max_order_value" > 0
                    )
                ),
                CONSTRAINT "ck_store_settings_currency_minor_units" CHECK (
                    "currency_minor_units" BETWEEN 0 AND 3
                ),
                CONSTRAINT "ck_store_settings_singleton" CHECK ("id" = 1),
                CONSTRAINT "pk_store_settings" PRIMARY KEY ("id")
            )
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
            DROP TABLE "store_settings"
        `);
  }
}
