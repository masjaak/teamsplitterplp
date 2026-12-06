import { describe, expect, it, vi } from "vitest";
import { ensureNeonRuntimeSchema } from "./neon_schema.ts";

describe("Neon runtime bootstrap", () => {
  it("creates the runtime document store and pushdown indexes once per client", async () => {
    const unsafe = vi.fn(async () => []);
    const sql = Object.assign(vi.fn(), { unsafe });
    await ensureNeonRuntimeSchema(sql as never);
    await ensureNeonRuntimeSchema(sql as never);
    const statements = unsafe.mock.calls.map(([query]) => query as string);
    expect(
      statements.some((query) => query.includes("CREATE SCHEMA IF NOT EXISTS plp_runtime")),
    ).toBe(true);
    expect(
      statements.some((query) =>
        query.includes("CREATE TABLE IF NOT EXISTS plp_runtime.documents"),
      ),
    ).toBe(true);
    expect(statements.some((query) => query.includes("USING gin (payload jsonb_path_ops)"))).toBe(
      true,
    );
    expect(statements.some((query) => query.includes("whatsappPhoneNormalized"))).toBe(true);
    expect(unsafe).toHaveBeenCalledTimes(statements.length);
  });

  it("creates the Admin auth stores and lookup indexes on an empty database", async () => {
    const statements: string[] = [];
    const sql = Object.assign(vi.fn(), {
      unsafe: vi.fn(async (query: string) => {
        statements.push(query);
        return [];
      }),
    });

    await ensureNeonRuntimeSchema(sql as never);

    for (const table of ["admins", "admin_access", "admin_sessions"]) {
      expect(statements).toContainEqual(
        expect.stringContaining(`CREATE TABLE IF NOT EXISTS plp_app.${table}`),
      );
    }
    expect(statements).toContainEqual(
      expect.stringContaining("CREATE INDEX IF NOT EXISTS plp_app_admins_username_lower_idx"),
    );
    expect(statements).toContainEqual(
      expect.stringContaining("CREATE INDEX IF NOT EXISTS plp_app_admin_sessions_admin_expiry_idx"),
    );
    for (const table of [
      "mabar_settings",
      "merch_settings",
      "community_settings",
      "community_invite_settings",
      "team_catalog_settings",
    ]) {
      expect(statements).toContainEqual(
        expect.stringContaining(`CREATE TABLE IF NOT EXISTS plp_app.${table}`),
      );
    }
  });
});
