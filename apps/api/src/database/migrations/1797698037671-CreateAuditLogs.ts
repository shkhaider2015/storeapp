import { MigrationInterface, QueryRunner } from 'typeorm';
import { appRole } from '../migration-helpers';

/**
 * audit_logs (docs/02-data-model.md §16): partitioned by month on created_at and
 * append-only. Hand-written because TypeORM cannot express partitioning; the entity
 * is synchronize: false so drift checks skip it.
 */
export class CreateAuditLogs1797698037671 implements MigrationInterface {
  name = 'CreateAuditLogs1797698037671';

  public async up(queryRunner: QueryRunner): Promise<void> {
    const app = appRole(queryRunner);

    await queryRunner.query(`
            CREATE TABLE "audit_logs" (
                "id" bigint GENERATED ALWAYS AS IDENTITY NOT NULL,
                "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
                "actor_type" text NOT NULL,
                "actor_id" uuid,
                "actor_roles" text[] NOT NULL DEFAULT '{}',
                "action" text NOT NULL,
                "entity_type" text,
                "entity_id" text,
                "before" jsonb,
                "after" jsonb,
                "diff" jsonb,
                "ip" inet,
                "user_agent" text,
                "request_id" text,
                "metadata" jsonb NOT NULL DEFAULT '{}'::jsonb,
                CONSTRAINT "ck_audit_logs_actor_type" CHECK (
                    "actor_type" IN ('STAFF', 'CUSTOMER', 'GUEST', 'SYSTEM', 'WEBHOOK', 'JOB')
                ),
                CONSTRAINT "pk_audit_logs" PRIMARY KEY ("id", "created_at")
            ) PARTITION BY RANGE ("created_at")
        `);
    // Created on every partition, present and future.
    await queryRunner.query(`
            CREATE INDEX "ix_audit_logs_entity" ON "audit_logs" ("entity_type", "entity_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_audit_logs_actor" ON "audit_logs" ("actor_id", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_audit_logs_action" ON "audit_logs" ("action", "created_at")
        `);
    await queryRunner.query(`
            CREATE INDEX "ix_audit_logs_created_at_brin" ON "audit_logs" USING brin ("created_at")
        `);
    // Catches rows whose month has no partition yet, so an insert never fails.
    await queryRunner.query(`CREATE TABLE "audit_logs_default" PARTITION OF "audit_logs" DEFAULT`);

    // Append-only (CLAUDE.md rule 15). Row triggers on the parent are cloned to every
    // partition; TRUNCATE triggers are not, so each partition gets its own.
    await queryRunner.query(`
            CREATE TRIGGER "trg_audit_logs_append_only"
            BEFORE UPDATE OR DELETE ON "audit_logs"
            FOR EACH ROW EXECUTE FUNCTION forbid_modification()
        `);
    for (const table of ['audit_logs', 'audit_logs_default']) {
      await queryRunner.query(`
            CREATE TRIGGER "trg_${table}_no_truncate"
            BEFORE TRUNCATE ON "${table}"
            FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()
        `);
      // Partitions can be addressed directly, so each one is locked down too.
      await queryRunner.query(`REVOKE UPDATE, DELETE, TRUNCATE ON "${table}" FROM PUBLIC, ${app}`);
    }

    // Creates this month's and the next months' partitions. Runs with the owner's
    // rights so the worker (app role, no DDL) can call it; partitions are in UTC months.
    await queryRunner.query(`
            CREATE FUNCTION ensure_audit_log_partitions(months_ahead integer)
            RETURNS TABLE (partition_name text, was_created boolean)
            LANGUAGE plpgsql
            SECURITY DEFINER
            SET search_path = pg_catalog, public, pg_temp
            AS $$
            DECLARE
                base timestamp := date_trunc('month', now() AT TIME ZONE 'UTC');
                month_start timestamptz;
                month_end timestamptz;
                part text;
                role_name text;
            BEGIN
                IF months_ahead IS NULL OR months_ahead < 0 OR months_ahead > 24 THEN
                    RAISE EXCEPTION 'months_ahead must be between 0 and 24';
                END IF;
                FOR i IN 0..months_ahead LOOP
                    month_start := (base + make_interval(months => i)) AT TIME ZONE 'UTC';
                    month_end := (base + make_interval(months => i + 1)) AT TIME ZONE 'UTC';
                    part := 'audit_logs_' || to_char(base + make_interval(months => i), '"y"YYYY"m"MM');
                    CONTINUE WHEN to_regclass('public.' || quote_ident(part)) IS NOT NULL;

                    partition_name := part;
                    -- Attaching would fail while the default partition holds rows of
                    -- this month; those need a manual move, so report and skip.
                    IF EXISTS (
                        SELECT 1 FROM public.audit_logs_default
                        WHERE created_at >= month_start AND created_at < month_end
                    ) THEN
                        was_created := false;
                        RETURN NEXT;
                        CONTINUE;
                    END IF;

                    EXECUTE format(
                        'CREATE TABLE public.%I PARTITION OF public.audit_logs FOR VALUES FROM (%L) TO (%L)',
                        part, month_start, month_end
                    );
                    EXECUTE format(
                        'CREATE TRIGGER %I BEFORE TRUNCATE ON public.%I '
                        'FOR EACH STATEMENT EXECUTE FUNCTION forbid_modification()',
                        'trg_' || part || '_no_truncate', part
                    );
                    -- Default privileges grant DML on new tables; take the writes back.
                    EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.%I FROM PUBLIC', part);
                    FOR role_name IN
                        SELECT DISTINCT a.grantee::regrole::text
                        FROM pg_class c, aclexplode(c.relacl) a
                        WHERE c.oid = to_regclass('public.' || quote_ident(part))
                          AND a.grantee <> c.relowner
                          AND a.grantee <> 0
                    LOOP
                        EXECUTE format('REVOKE UPDATE, DELETE, TRUNCATE ON public.%I FROM %s', part, role_name);
                    END LOOP;

                    was_created := true;
                    RETURN NEXT;
                END LOOP;
            END;
            $$
        `);
    await queryRunner.query(
      `REVOKE ALL ON FUNCTION ensure_audit_log_partitions(integer) FROM PUBLIC`,
    );
    await queryRunner.query(
      `GRANT EXECUTE ON FUNCTION ensure_audit_log_partitions(integer) TO ${app}`,
    );
    await queryRunner.query(`SELECT ensure_audit_log_partitions(3)`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP FUNCTION ensure_audit_log_partitions(integer)`);
    // Drops the partitions too.
    await queryRunner.query(`DROP TABLE "audit_logs"`);
  }
}
