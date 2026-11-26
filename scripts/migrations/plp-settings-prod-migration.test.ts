import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const schemaMigration = readFileSync(
  "supabase/migrations/20261126005822_plp_settings_runtime_schema.sql",
  "utf8",
);
const importMigrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_plp_settings_source_import.sql"),
);
const importMigration = importMigrationName
  ? readFileSync(`supabase/migrations/${importMigrationName}`, "utf8")
  : "";
const sourceSchema = readFileSync("convex/schema.ts", "utf8");
const runtimeContractTest = readFileSync("scripts/migrations/test_settings_contracts.sql", "utf8");
const sourceCountGate =
  importMigration.match(/FOREACH source_collection IN ARRAY ARRAY\[([\s\S]*?)\] LOOP/)?.[1] ?? "";

describe("settings schema and source import migrations", () => {
  it("creates the DEV schema and runtime independently of source-delta cutover", () => {
    expect(schemaMigration).toContain("CREATE TABLE IF NOT EXISTS plp_app.mabar_settings");
    expect(schemaMigration).toContain("CREATE TABLE IF NOT EXISTS plp_app.community_settings");
    expect(schemaMigration).toContain("public.plp_settings_v1(p_operation text, p_args jsonb)");
    expect(schemaMigration).not.toContain("source_deltas_synced");
    expect(schemaMigration).not.toContain("plp_runtime.compat_documents");
  });

  it("keeps source import behind verified source-delta reconciliation", () => {
    expect(importMigration).toContain("source_deltas_synced");
    expect(importMigration).toContain("status = 'passed'");
    expect(importMigration).toContain("evidence_ref IS NOT NULL");
    expect(importMigration).toContain("verified_at IS NOT NULL");
    expect(importMigration).toContain("FROM plp_runtime.compat_documents");
    expect(importMigration).toContain("ON CONFLICT (id) DO NOTHING");
  });

  it("keeps database access service-only and gates writes through an active admin session", () => {
    expect(schemaMigration).toContain(
      "ALTER TABLE plp_app.mabar_settings ENABLE ROW LEVEL SECURITY",
    );
    expect(schemaMigration).toContain(
      "REVOKE ALL ON plp_app.mabar_settings FROM PUBLIC, anon, authenticated",
    );
    expect(schemaMigration).toContain("SECURITY INVOKER");
    expect(schemaMigration).toContain("public.plp_admin_session_v1(p_args->>'adminToken') IS NULL");
    expect(schemaMigration).toMatch(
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
      fields: [
        "heroImageStorageId",
        "introText",
        "sosmedLinks",
        "adminWhatsappNumber",
        "upcomingEvents",
        "championShowcases",
      ],
      fixture: "fixture-community-settings",
    },
    {
      collection: "communityInviteSettings",
      table: "plp_app.community_invite_settings",
      fields: [
        "key",
        "mode",
        "controlledProfileIds",
        "recipientPolicy",
        "maxRecipients",
        "updatedBy",
      ],
      fixture: "fixture-community-invite-settings",
    },
    {
      collection: "teamCatalogSettings",
      table: "plp_app.team_catalog_settings",
      fields: ["disabledCodes", "updatedAt"],
      fixture: "fixture-team-catalog-settings",
    },
  ])(
    "preserves the distinct $collection source contract",
    ({ collection, table, fields, fixture }) => {
      expect(sourceSchema).toContain(`${collection}: defineTable`);
      expect(schemaMigration).toContain(`CREATE TABLE IF NOT EXISTS ${table}`);
      expect(importMigration).toContain(`INSERT INTO ${table}`);
      expect(importMigration).toMatch(new RegExp(`collection_name\\s*=\\s*'${collection}'`));
      expect(sourceCountGate).toContain(`'${collection}'`);
      expect(schemaMigration).toContain(`ALTER TABLE ${table} ENABLE ROW LEVEL SECURITY`);
      expect(schemaMigration).toContain(`REVOKE ALL ON ${table} FROM PUBLIC, anon, authenticated`);
      if (collection === "mabarSettings") {
        expect(importMigration).toMatch(/ON CONFLICT \(id\) DO UPDATE[\s\S]*?GREATEST/i);
      } else {
        expect(importMigration).toMatch(new RegExp(`ON CONFLICT \\(id\\) DO NOTHING`));
      }
      expect(schemaMigration).not.toContain(`plp_app.settings_documents`);
      for (const field of fields) {
        expect(sourceSchema).toContain(field);
        expect(schemaMigration).toMatch(new RegExp(`payload->>?\\s*'${field}'`));
      }
      expect(runtimeContractTest).toContain(`'${fixture}'`);
      expect(runtimeContractTest).toContain(`INSERT INTO ${table}`);
    },
  );

  it("keeps source JSON unchanged and aborts on conflicting replayed identifiers", () => {
    expect(importMigration).toContain("source payload conflict for collection % and id %");
    expect(importMigration).toMatch(/SELECT\s+convex_id,\s*payload,\s*source_run_id/s);
    expect(importMigration).toContain("ON CONFLICT (id) DO NOTHING");
  });

  it("contains no destructive migration statements", () => {
    expect(schemaMigration).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
    expect(importMigration).not.toMatch(/\b(DROP|TRUNCATE|DELETE\s+FROM)\b/i);
  });
});
