import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const importMigrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_plp_settings_source_import.sql"),
);
const importMigration = importMigrationName
  ? readFileSync(`supabase/migrations/${importMigrationName}`, "utf8")
  : "";
const fieldPolicy = readFileSync("docs/migration/settings-field-reconciliation.md", "utf8");

describe("settings source reconciliation", () => {
  it("allows only the verified mabar timestamp differences and preserves their newer values", () => {
    expect(importMigration).toContain("target.source_run_id IS DISTINCT FROM source.source_run_id");
    expect(importMigration).toContain("target.payload - ARRAY['updatedAt', 'portalUpdatedAt']");
    expect(importMigration).toMatch(/greatest\(/i);
    expect(importMigration).toContain("updatedAt");
    expect(importMigration).toContain("portalUpdatedAt");
    expect(importMigration).toMatch(/ON CONFLICT \(id\) DO UPDATE[\s\S]*?GREATEST/i);
  });

  it("documents the exact field policy and the source cutoff limitation", () => {
    expect(fieldPolicy).toContain("updatedAt");
    expect(fieldPolicy).toContain("portalUpdatedAt");
    expect(fieldPolicy).toContain("source_run_id");
    expect(fieldPolicy.toLowerCase()).toContain("reject");
    expect(fieldPolicy).toContain("2026-11-26T04:33:59.772Z");
    expect(fieldPolicy).toContain("write freeze is not attested");
  });
});
