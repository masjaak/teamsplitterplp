import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  new URL(
    "../../supabase/migrations/20261126005835_plp_admin_dashboard_runtime.sql",
    import.meta.url,
  ),
  "utf8",
);
const fixture = readFileSync(
  new URL("./test_admin_dashboard_runtime.sql", import.meta.url),
  "utf8",
);

describe("canonical admin dashboard database contract", () => {
  it("uses the relational tournament source and preserves summary semantics", () => {
    expect(migration).toContain("public.plp_admin_dashboard_summary_v1(p_admin_token text)");
    expect(migration).toContain("FROM plp_domain.rooms room");
    expect(migration).toContain("FROM plp_domain.tournaments tournament");
    expect(migration).toContain("FROM plp_domain.tournament_participants participant");
    expect(migration).toContain("room.status IN ('Open', 'Closed')");
    expect(migration).toContain("room.registration_state IS DISTINCT FROM 'closed'");
    expect(migration).toContain("participant.status = 'selected'");
    expect(migration).toContain("tournament.status = 'draft'");
  });

  it("validates the PLP runtime namespace without treating it as a relation", () => {
    expect(migration).toContain("pg_catalog.to_regnamespace('plp_runtime')");
    expect(migration).not.toContain("pg_catalog.to_regclass('plp_runtime')");
  });

  it("requires the dashboard capability and grants execution only to the Edge service role", () => {
    expect(migration).toContain("public.plp_admin_session_v1(p_admin_token)");
    expect(migration).toContain("? 'dashboard'");
    expect(migration).toContain("gate.gate_key = 'source_deltas_synced'");
    expect(migration).toContain("gate.status = 'passed'");
    expect(migration).toContain("ADMIN_DASHBOARD_SOURCE_NOT_RECONCILED");
    expect(migration).toContain(
      "REVOKE ALL ON FUNCTION public.plp_admin_dashboard_summary_v1(text)",
    );
    expect(migration).toContain(
      "GRANT EXECUTE ON FUNCTION public.plp_admin_dashboard_summary_v1(text) TO service_role",
    );
    expect(migration).toContain("search_path = ''");
    expect(fixture).toContain("not-a-valid-session-token");
    expect(fixture).toContain("plp.test_admin_token");
    expect(fixture).toContain("source_deltas_synced");
    expect(fixture).toContain("ADMIN_DASHBOARD_SOURCE_NOT_RECONCILED");
  });
});
