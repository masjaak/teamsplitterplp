import { describe, expect, it } from "vitest";
import { bootstrapNeonAdmin } from "./bootstrap-neon-admin-lib.mjs";

function fakeDatabase(initialCount = 0) {
  const statements: Array<{ query: string; values: unknown[] }> = [];
  let count = initialCount;
  const db: any = {
    unsafe: async (query: string, values: unknown[] = []) => {
      statements.push({ query, values });
      if (query.includes("SELECT count(*)::int AS count FROM plp_app.admins")) return [{ count }];
      if (query.includes("INSERT INTO plp_app.admins")) count++;
      return [];
    },
    begin: async (_options: string, run: (tx: any) => Promise<unknown>) => run(db),
  };
  return { db, statements };
}

describe("Neon Admin bootstrap", () => {
  it("creates one superadmin using the canonical Neon auth stores", async () => {
    const { db, statements } = fakeDatabase();

    await bootstrapNeonAdmin(db, "owner", "a-strong-password");

    const adminInsert = statements.find(({ query }) =>
      query.includes("INSERT INTO plp_app.admins"),
    );
    const accessInsert = statements.find(({ query }) =>
      query.includes("INSERT INTO plp_app.admin_access"),
    );
    expect(adminInsert?.values[1]).toBe("owner");
    expect(adminInsert?.values[2]).toMatch(/^[a-f0-9]{64}$/);
    expect(adminInsert?.values).not.toContain("a-strong-password");
    expect(accessInsert?.query).toContain("'superadmin','active'");
    expect(accessInsert?.values[1]).toBe(adminInsert?.values[0]);
  });

  it("refuses to bootstrap after an Admin already exists", async () => {
    const { db, statements } = fakeDatabase(1);

    await expect(bootstrapNeonAdmin(db, "owner", "a-strong-password")).rejects.toThrow(
      "only allowed while no Admin accounts exist",
    );
    expect(statements.some(({ query }) => query.includes("INSERT INTO plp_app.admins"))).toBe(
      false,
    );
  });
});
