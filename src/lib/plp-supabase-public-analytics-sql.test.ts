import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261121174719_plp_analytics_runtime_dev.sql",
  "utf8",
);
const contract = readFileSync("scripts/migrations/test_plp_analytics_runtime_dev.sql", "utf8");
const rollback = readFileSync("scripts/migrations/rollback_plp_analytics_runtime_dev.sql", "utf8");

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
});
