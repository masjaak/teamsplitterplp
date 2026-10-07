import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin } from "./test_admin_helpers";

function createTest() {
  return convexTest(schema, convexModules);
}

const row = {
  rowNumber: 1,
  displayName: "Lifecycle Member",
  status: "unclaimed" as const,
  rawRow: "{}",
  normalizedSearchText: "lifecycle member",
};

describe("Database Member import lifecycle", () => {
  it("records chunk failures and rejects further writes without deleting partial rows", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "member-import-lifecycle", ["member_database"]),
    );
    const importId = await t.mutation(api.memberDatabase.createMemberImport, {
      adminToken,
      fileName: "members.csv",
      source: "csv",
      rowCount: 2,
    });
    await t.mutation(api.memberDatabase.addMemberImportRows, {
      adminToken,
      importId,
      rows: [row],
    });
    const failureMessage = "Batch write failed. ".repeat(30);

    await expect(
      t.mutation(api.memberDatabase.markMemberImportFailed, {
        adminToken,
        importId,
        errorMessage: failureMessage,
      }),
    ).resolves.toEqual({ status: "failed" });

    const before = await t.run(async (ctx) => ({
      imports: await ctx.db.query("memberImports").collect(),
      rows: await ctx.db.query("memberDatabaseRows").collect(),
    }));
    expect(before.imports[0]).toMatchObject({
      status: "failed",
    });
    expect(before.imports[0]?.errorMessage).toBe(failureMessage.slice(0, 300));
    expect(before.rows).toHaveLength(1);

    await expect(
      t.mutation(api.memberDatabase.addMemberImportRows, {
        adminToken,
        importId,
        rows: [{ ...row, rowNumber: 2 }],
      }),
    ).rejects.toThrow("Import sudah tidak berstatus preview.");
    await expect(
      t.mutation(api.memberDatabase.finalizeMemberImport, {
        adminToken,
        importId,
        importedCount: 2,
        duplicateCount: 0,
        needsReviewCount: 0,
        invalidCount: 0,
      }),
    ).rejects.toThrow("Import sudah tidak berstatus preview.");

    await expect(
      t.run(async (ctx) => ({
        imports: await ctx.db.query("memberImports").collect(),
        rows: await ctx.db.query("memberDatabaseRows").collect(),
      })),
    ).resolves.toEqual(before);
  });

  it("keeps an imported record terminal when failure reconciliation arrives late", async () => {
    const t = createTest();
    const adminToken = await t.run((ctx) =>
      createTestAdmin(ctx, "member-import-late-response", ["member_database"]),
    );
    const importId = await t.mutation(api.memberDatabase.createMemberImport, {
      adminToken,
      fileName: "members.csv",
      source: "csv",
      rowCount: 1,
    });
    await t.mutation(api.memberDatabase.addMemberImportRows, {
      adminToken,
      importId,
      rows: [row],
    });
    await t.mutation(api.memberDatabase.finalizeMemberImport, {
      adminToken,
      importId,
      importedCount: 1,
      duplicateCount: 0,
      needsReviewCount: 0,
      invalidCount: 0,
    });

    await expect(
      t.mutation(api.memberDatabase.markMemberImportFailed, {
        adminToken,
        importId,
        errorMessage: "Client lost the finalize response.",
      }),
    ).resolves.toEqual({ status: "imported" });
    await expect(
      t.mutation(api.memberDatabase.addMemberImportRows, {
        adminToken,
        importId,
        rows: [{ ...row, rowNumber: 2 }],
      }),
    ).rejects.toThrow("Import sudah tidak berstatus preview.");
    await expect(
      t.query(api.memberDatabase.listMemberImports, { adminToken }),
    ).resolves.toEqual([
      expect.objectContaining({ _id: importId, status: "imported", importedCount: 1 }),
    ]);
  });
});
