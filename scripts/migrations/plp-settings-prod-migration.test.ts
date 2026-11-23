import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migration = readFileSync(
  "supabase/migrations/20261123031900_plp_settings_runtime_prod.sql",
  "utf8",
);
const sourceSchema = readFileSync("convex/schema.ts", "utf8");
const runtimeContractTest = readFileSync("scripts/migrations/test_settings_contracts.sql", "utf8");
const sourceCountGate =
  migration.match(/FOREACH source_collection IN ARRAY ARRAY\[([\s\S]*?)\] LOOP/)?.[1] ?? "";

describe("additive PROD settings runtime migration", () => {
  it("seeds the new runtime table from the preserved compatibility document without overwriting", () => {
    expect(migration).toContain("CREATE TABLE IF NOT EXISTS plp_app.mabar_settings");
    expect(migration).toContain("source_deltas_synced");
    expect(migration).toContain("evidence_ref IS NOT NULL");
    expect(migration).toContain("Expected exactly one reconciled mabarSettings document");
    expect(migration).toContain("FROM plp_runtime.compat_documents");
    expect(migration).toMatch(/collection_name\s*=\s*'mabarSettings'/);
    expect(migration).toContain("ON CONFLICT (id) DO NOTHING");
  });

  it("keeps database access service-only and gates writes through an active admin session", () => {
    expect(migration).toContain("ALTER TABLE plp_app.mabar_settings ENABLE ROW LEVEL SECURITY");
    expect(migration).toContain(
      "REVOKE ALL ON plp_app.mabar_settings FROM PUBLIC, anon, authenticated",
    );
    expect(migration).toContain("SECURITY INVOKER");
    expect(migration).toContain("public.plp_admin_session_v1(p_args->>'adminToken') IS NULL");
    expect(migration).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.plp_settings_v1\(text,\s*jsonb\) TO service_role/,
    );
  });

  it.each([
    {
      collection: "merchSettings",
      table: "plp_app.merch_settings",
      fields: ["sourceMode", "landingAutoplayEnabled", "landingAutoplayIntervalMs", "orderingMode"],
      fixture: "fixture-merch-settings",
    },
    {
      collection: "communitySettings",
      table: "plp_app.community_settings",
      fields: ["heroImageStorageId", "introText", "sosmedLinks", "adminWhatsappNumber", "upcomingEvents", "championShowcases"],
      fixture: "fixture-community-settings",
    },
    {
      collection: "communityInviteSettings",
      table: "plp_app.community_invite_settings",
      fields: ["key", "mode", "controlledProfileIds", "recipientPolicy", "maxRecipients", "updatedBy"],
      fixture: "fixture-community-invite-settings",
    },
    {
      collection: "teamCatalogSettings",
      table: "plp_app.team_catalog_settings",
      fields: ["disabledCodes", "updatedAt"],
      fixture: "fixture-team-catalog-settings",
    },
  ])("preserves the distinct $collection source contract", ({ collection, table, fields, fixture }) => {
    expect(sourceSchema).toContain(`${collection}: defineTable`);
    expect(migration).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
    expect(migration).toContain(`INSERT INTO ${table}`);
    expect(migration).toMatch(new RegExp(`collection_name\\s*=\\s*'${collection}'`));
    expect(sourceCountGate).toContain(`'${collection}'`);
    expect(migration).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
    expect(migration).toContain(`REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated`);
    expect(migration).toMatch(new RegExp(`ON CONFLICT \\(id\\) DO NOTHING`));
    expect(migration).not.toContain(`plp_app.settings_documents`);
    for (const field of fields) {
      expect(sourceSchema).toContain(field);
      expect(migration).toMatch(new RegExp(`payload->>?\\s*'${field}'`));
    }
    expect(runtimeContractTest).toContain(`'${fixture}'`);
    expect(runtimeContractTest).toContain(`FROM ${table}`);
  });

  it("keeps source JSON unchanged and aborts on conflicting replayed identifiers", () => {
    expect(migration).toContain("source payload conflict for collection % and id %");
    expect(migration).toMatch(/SELECT\s+convex_id,\s*payload,\s*source_run_id/s);
    expect(migration).toContain("ON CONFLICT (id) DO NOTHING");
    expect(runtimeContractTest).toContain("payload = source.payload");
  });

  it("contains no destructive migration statements", () => {
    expect(migration).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  });
});
