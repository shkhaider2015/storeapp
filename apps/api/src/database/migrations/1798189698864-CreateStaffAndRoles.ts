import { MigrationInterface, QueryRunner } from 'typeorm';

const STATUS_ENTITY_TYPES_BEFORE = `'ORDER', 'PAYMENT', 'SHIPMENT', 'RETURN', 'FULFILLMENT_TASK', 'REFUND'`;

/**
 * Staff accounts, roles and permissions (docs/02-data-model.md §6), single-use email
 * link tokens, the store_settings.updated_by foreign key, and STAFF_USER status history.
 */
export class CreateStaffAndRoles1798189698864 implements MigrationInterface {
  name = 'CreateStaffAndRoles1798189698864';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // Case-insensitive emails. Trusted extension: the database owner may create it.
    await queryRunner.query(`CREATE EXTENSION IF NOT EXISTS citext`);
    await queryRunner.query(`
            CREATE TABLE "staff_users" (
                "id" uuid NOT NULL,
                "full_name" text NOT NULL,
                "email" citext NOT NULL,
                "phone_e164" text,
                "password_hash" text,
                "status" text NOT NULL,
                "password_change_required" boolean NOT NULL DEFAULT false,
                "perms_version" integer NOT NULL DEFAULT '1',
                "last_login_at" TIMESTAMP WITH TIME ZONE,
                "failed_login_count" integer NOT NULL DEFAULT '0',
                "locked_until" TIMESTAMP WITH TIME ZONE,
                "preferred_locale" text NOT NULL DEFAULT 'en',
                "created_by" uuid,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_staff_users_active_has_password" CHECK (
                    "status" <> 'ACTIVE'
                    OR "password_hash" IS NOT NULL
                ),
                CONSTRAINT "ck_staff_users_failed_login_count" CHECK ("failed_login_count" >= 0),
                CONSTRAINT "ck_staff_users_locale" CHECK ("preferred_locale" IN ('en', 'ur')),
                CONSTRAINT "ck_staff_users_status" CHECK ("status" IN ('INVITED', 'ACTIVE', 'DEACTIVATED')),
                CONSTRAINT "pk_staff_users" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_staff_users_created_by" ON "staff_users" ("created_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_staff_users_status" ON "staff_users" ("status")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_staff_users_email" ON "staff_users" ("email")
        `);
    await queryRunner.query(`
            CREATE TABLE "permissions" (
                "code" text NOT NULL,
                "group" text NOT NULL,
                "description" text NOT NULL,
                CONSTRAINT "pk_permissions" PRIMARY KEY ("code")
            )
        `);
    await queryRunner.query(`
            CREATE TABLE "roles" (
                "id" uuid NOT NULL,
                "code" text NOT NULL,
                "name" text NOT NULL,
                "description" text,
                "is_system" boolean NOT NULL DEFAULT false,
                "version" integer NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_roles" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_roles_code" ON "roles" ("code")
        `);
    await queryRunner.query(`
            CREATE TABLE "role_permissions" (
                "role_id" uuid NOT NULL,
                "permission_code" text NOT NULL,
                CONSTRAINT "pk_role_permissions" PRIMARY KEY ("role_id", "permission_code")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_role_permissions_permission" ON "role_permissions" ("permission_code")
        `);
    await queryRunner.query(`
            CREATE TABLE "staff_user_roles" (
                "staff_user_id" uuid NOT NULL,
                "role_id" uuid NOT NULL,
                "assigned_by" uuid,
                "assigned_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "pk_staff_user_roles" PRIMARY KEY ("staff_user_id", "role_id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_staff_user_roles_assigned_by" ON "staff_user_roles" ("assigned_by")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_staff_user_roles_role" ON "staff_user_roles" ("role_id")
        `);
    await queryRunner.query(`
            CREATE TABLE "auth_tokens" (
                "id" uuid NOT NULL,
                "subject_type" text NOT NULL,
                "subject_id" uuid NOT NULL,
                "purpose" text NOT NULL,
                "token_hash" text NOT NULL,
                "target" text,
                "expires_at" TIMESTAMP WITH TIME ZONE NOT NULL,
                "used_at" TIMESTAMP WITH TIME ZONE,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                CONSTRAINT "ck_auth_tokens_purpose" CHECK (
                    "purpose" IN ('STAFF_INVITE', 'PASSWORD_RESET', 'EMAIL_VERIFY')
                ),
                CONSTRAINT "ck_auth_tokens_subject_type" CHECK ("subject_type" IN ('STAFF', 'CUSTOMER')),
                CONSTRAINT "pk_auth_tokens" PRIMARY KEY ("id")
            )
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_auth_tokens_subject" ON "auth_tokens" ("subject_type", "subject_id", "purpose")
        `);
    await queryRunner.query(`
            CREATE UNIQUE INDEX "uq_auth_tokens_token_hash" ON "auth_tokens" ("token_hash")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_store_settings_updated_by" ON "store_settings" ("updated_by")
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_users"
            ADD CONSTRAINT "fk_staff_users_created_by" FOREIGN KEY ("created_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    // Hand-written: staff accounts did not exist before, so any updated_by value points
    // nowhere. Clear it so the foreign key can be added (the audit log keeps the actor).
    await queryRunner.query(
      `UPDATE "store_settings" SET "updated_by" = NULL WHERE "updated_by" IS NOT NULL`,
    );
    await queryRunner.query(`
            ALTER TABLE "store_settings"
            ADD CONSTRAINT "fk_store_settings_updated_by" FOREIGN KEY ("updated_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "role_permissions"
            ADD CONSTRAINT "fk_role_permissions_role" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "role_permissions"
            ADD CONSTRAINT "fk_role_permissions_permission" FOREIGN KEY ("permission_code") REFERENCES "permissions"("code") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles"
            ADD CONSTRAINT "fk_staff_user_roles_staff_user" FOREIGN KEY ("staff_user_id") REFERENCES "staff_users"("id") ON DELETE CASCADE ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles"
            ADD CONSTRAINT "fk_staff_user_roles_role" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE NO ACTION
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles"
            ADD CONSTRAINT "fk_staff_user_roles_assigned_by" FOREIGN KEY ("assigned_by") REFERENCES "staff_users"("id") ON DELETE
            SET NULL ON UPDATE NO ACTION
        `);

    // --- Hand-written: staff status changes go through the state machine (rule 6) ---
    // TypeORM does not diff CHECK constraints.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE}, 'STAFF_USER'))
        `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    // NOT VALID: status_history is append-only, so STAFF_USER rows written since stay.
    await queryRunner.query(
      `ALTER TABLE "status_history" DROP CONSTRAINT "ck_status_history_entity_type"`,
    );
    await queryRunner.query(`
            ALTER TABLE "status_history" ADD CONSTRAINT "ck_status_history_entity_type"
            CHECK ("entity_type" IN (${STATUS_ENTITY_TYPES_BEFORE})) NOT VALID
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles" DROP CONSTRAINT "fk_staff_user_roles_assigned_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles" DROP CONSTRAINT "fk_staff_user_roles_role"
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_user_roles" DROP CONSTRAINT "fk_staff_user_roles_staff_user"
        `);
    await queryRunner.query(`
            ALTER TABLE "role_permissions" DROP CONSTRAINT "fk_role_permissions_permission"
        `);
    await queryRunner.query(`
            ALTER TABLE "role_permissions" DROP CONSTRAINT "fk_role_permissions_role"
        `);
    await queryRunner.query(`
            ALTER TABLE "store_settings" DROP CONSTRAINT "fk_store_settings_updated_by"
        `);
    await queryRunner.query(`
            ALTER TABLE "staff_users" DROP CONSTRAINT "fk_staff_users_created_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_store_settings_updated_by"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_auth_tokens_token_hash"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_auth_tokens_subject"
        `);
    await queryRunner.query(`
            DROP TABLE "auth_tokens"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_staff_user_roles_role"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_staff_user_roles_assigned_by"
        `);
    await queryRunner.query(`
            DROP TABLE "staff_user_roles"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_role_permissions_permission"
        `);
    await queryRunner.query(`
            DROP TABLE "role_permissions"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_roles_code"
        `);
    await queryRunner.query(`
            DROP TABLE "roles"
        `);
    await queryRunner.query(`
            DROP TABLE "permissions"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."uq_staff_users_email"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_staff_users_status"
        `);
    await queryRunner.query(`
            DROP INDEX "public"."ix_staff_users_created_by"
        `);
    await queryRunner.query(`
            DROP TABLE "staff_users"
        `);
    // citext is left installed: other objects may use it.
  }
}
