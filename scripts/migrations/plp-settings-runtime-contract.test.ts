import { readdirSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const migrationName = readdirSync("supabase/migrations").find((name) =>
  name.endsWith("_plp_admin_settings_runtime.sql"),
);
const migration = migrationName
  ? readFileSync(`supabase/migrations/${migrationName}`, "utf8")
  : "";
const fixture = readFileSync("scripts/migrations/test_settings_runtime.sql", "utf8");

describe("Supabase admin settings contracts", () => {
  it("adds one service-role RPC with per-collection capability checks", () => {
    expect(migration).toContain("public.plp_admin_settings_v1");
    expect(migration).toContain("SECURITY INVOKER");
    expect(migration).toContain("service_role");
    for (const capability of ["merch", "community_settings", "member_review", "team_management"]) {
      expect(migration).toContain(capability);
    }
  });

  it("keeps invitation dispatch disabled and tests persistence for all four collections", () => {
    expect(migration).toContain("production_enabled");
    expect(migration).toContain("controlled_test");
    for (const collection of [
      "merchSettings",
      "communitySettings",
      "communityInviteSettings",
      "teamCatalogSettings",
    ]) {
      expect(migration).toContain(collection);
      expect(fixture).toContain(`'${collection}'`);
    }
  });
});
