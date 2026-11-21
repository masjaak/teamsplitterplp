import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261121174719_plp_analytics_runtime_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_analytics_runtime_dev.sql", "utf8");
const rollback = readFileSync("scripts/migrations/rollback_plp_analytics_runtime_dev.sql", "utf8");
const adminMigration = readFileSync(
  "supabase/migrations/20261122100000_plp_admin_analytics_stats_dev.sql",
  "utf8",
);
const adminContract = readFileSync(
  "scripts/migrations/test_plp_admin_analytics_stats_dev.sql",
  "utf8",
);
const adminRollback = readFileSync(
  "scripts/migrations/rollback_plp_admin_analytics_stats_dev.sql",
  "utf8",
);

describe("public Supabase analytics event migration contract", () => {
  it("preserves the source projection and writes identity from the verified JWT", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS plp_domain.analytics_events");
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS plp_domain.analytics_counters");
    expect(migration).toContain("CREATE UNIQUE INDEX IF NOT EXISTS analytics_events_event_id_uq");
    expect(migration).toContain("auth.jwt()->>'sub'");
    expect(migration).toContain("ON CONFLICT (event_id) WHERE event_id IS NOT NULL DO NOTHING");
    expect(
      migration.match(/CREATE TABLE IF NOT EXISTS plp_domain\.analytics_events/g),
    ).toHaveLength(1);
    expect(
      migration.match(
        /CREATE OR REPLACE FUNCTION plp_runtime\.record_analytics_event_internal_v1/g,
      ),
    ).toHaveLength(1);
    expect(migration).toContain("source_payload");
    expect(migration).toContain("SECURITY DEFINER SET search_path = ''");
    expect(migration).toContain("LANGUAGE sql SECURITY DEFINER SET search_path = ''");
    expect(migration).toContain(
      "source_payload=stored.source_payload||pg_catalog.jsonb_build_object(",
    );
  });

  it("keeps application tables private and includes transactional security tests and rollback", () => {
    expect(migration).toContain("REVOKE ALL ON plp_domain.analytics_events");
    expect(migration).toContain("REVOKE ALL ON plp_domain.analytics_counters");
    expect(migration).toContain("GRANT EXECUTE ON FUNCTION public.plp_record_analytics_event_v1");
    expect(migration).toContain(
      "has_function_privilege('anon','plp_runtime.record_analytics_event_internal_v1",
    );
    expect(contract).toContain("Analytics event idempotency mismatch");
    expect(contract).toContain("Client-supplied Clerk identity was persisted");
    expect(rollback).toContain("Cannot rollback analytics with Supabase writes");
    expect(rollback).toContain("DROP FUNCTION IF EXISTS public.plp_record_analytics_event_v1");
    expect(rollback).toContain("DROP TABLE IF EXISTS plp_domain.analytics_events");
  });

  it("keeps admin analytics behind the DEV session boundary and publishes only a coarse signal", () => {
    expect(adminMigration).toContain("public.plp_admin_analytics_stats_v1(p_admin_token text)");
    expect(adminMigration).toContain("public.plp_admin_session_v1(p_admin_token)");
    expect(adminMigration).toContain("ADMIN_RBAC_FORBIDDEN");
    expect(adminMigration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_admin_analytics_stats_v1(text) TO service_role",
    );
    expect(adminMigration).toContain(
      "CREATE TABLE IF NOT EXISTS public.plp_admin_analytics_signal_v1",
    );
    expect(adminMigration).toContain("updated_at_ms<v_bucket_ms");
    expect(adminMigration).toContain(
      "ALTER PUBLICATION supabase_realtime ADD TABLE public.plp_admin_analytics_signal_v1",
    );
    expect(adminMigration).not.toContain("GRANT SELECT ON plp_domain.analytics_events");
    expect(adminContract).toContain("Admin without dashboard capability was accepted");
    expect(adminContract).toContain("Analytics insert did not emit Realtime invalidation");
    expect(adminRollback).toContain(
      "DROP FUNCTION IF EXISTS public.plp_admin_analytics_stats_v1(text)",
    );
  });
});
