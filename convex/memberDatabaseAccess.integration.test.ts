import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import { api } from "./_generated/api";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestAdmin, createTestSuperadmin } from "./test_admin_helpers";

function createTest() { return convexTest(schema, convexModules); }
type Test = ReturnType<typeof createTest>;

const importRow = {
  rowNumber: 1, displayName: "Database Member", mlbbNickname: "db-player",
  mlbbId: "12345678", role: "Mid", rank: "Epic", email: "member@example.test",
  phone: "628123456789", status: "unclaimed" as const,
  rawRow: '{"private":"spreadsheet value"}', normalizedSearchText: "database member db-player",
};

async function seedFixture(t: Test) {
  return t.run(async (ctx) => {
    const importId = await ctx.db.insert("memberImports", {
      fileName: "fixture.csv", uploadedAt: 1, rowCount: 2, status: "preview", source: "csv", createdAt: 1, updatedAt: 1,
    });
    const rowId = await ctx.db.insert("memberDatabaseRows", { ...importRow, importId, createdAt: 1, updatedAt: 1 });
    const duplicateId = await ctx.db.insert("memberDatabaseRows", { ...importRow, rowNumber: 2, importId, createdAt: 2, updatedAt: 2 });
    const claimId = await ctx.db.insert("memberClaims", {
      memberDatabaseRowId: rowId, clerkUserId: "member-owner", status: "pending", matchReason: "manual",
      requestedAt: 1, createdAt: 1, updatedAt: 1,
    });
    return { importId, rowId, duplicateId, claimId };
  });
}
type Fixture = Awaited<ReturnType<typeof seedFixture>>;
type Operation = { name: string; invoke: (t: Test, f: Fixture, adminToken: string) => Promise<unknown> };

// Complete private API catalog: 10 import/table + 8 edit/export/audit + 4 claim endpoints.
const operations: Operation[] = [
  { name: "generateMemberImportUploadUrl", invoke: (t, _, adminToken) => t.mutation(api.memberDatabase.generateMemberImportUploadUrl, { adminToken }) },
  { name: "createMemberImport", invoke: (t, _, adminToken) => t.mutation(api.memberDatabase.createMemberImport, { adminToken, fileName: "new.csv", source: "csv", rowCount: 1 }) },
  { name: "addMemberImportRows", invoke: (t, f, adminToken) => t.mutation(api.memberDatabase.addMemberImportRows, { adminToken, importId: f.importId, rows: [importRow] }) },
  { name: "finalizeMemberImport", invoke: (t, f, adminToken) => t.mutation(api.memberDatabase.finalizeMemberImport, { adminToken, importId: f.importId, importedCount: 2, duplicateCount: 0, needsReviewCount: 0, invalidCount: 0 }) },
  { name: "markMemberImportFailed", invoke: (t, f, adminToken) => t.mutation(api.memberDatabase.markMemberImportFailed, { adminToken, importId: f.importId, errorMessage: "Failed" }) },
  { name: "deleteMemberImport", invoke: (t, f, adminToken) => t.mutation(api.memberDatabase.deleteMemberImport, { adminToken, importId: f.importId }) },
  { name: "listMemberImports", invoke: (t, _, adminToken) => t.query(api.memberDatabase.listMemberImports, { adminToken }) },
  { name: "getMemberDatabaseStats", invoke: (t, _, adminToken) => t.query(api.memberDatabase.getMemberDatabaseStats, { adminToken }) },
  { name: "listMemberDatabaseRows", invoke: (t, _, adminToken) => t.query(api.memberDatabase.listMemberDatabaseRows, { adminToken }) },
  { name: "getMemberDatabaseRowDetail", invoke: (t, f, adminToken) => t.query(api.memberDatabase.getMemberDatabaseRowDetail, { adminToken, rowId: f.rowId }) },
  { name: "getMemberImportDetail", invoke: (t, f, adminToken) => t.query(api.memberDatabaseAdmin.getMemberImportDetail, { adminToken, importId: f.importId }) },
  { name: "listMemberRowsForExport", invoke: (t, _, adminToken) => t.query(api.memberDatabaseAdmin.listMemberRowsForExport, { adminToken }) },
  { name: "listDuplicateMemberGroups", invoke: (t, _, adminToken) => t.query(api.memberDatabaseAdmin.listDuplicateMemberGroups, { adminToken }) },
  { name: "updateMemberDatabaseRow", invoke: (t, f, adminToken) => t.mutation(api.memberDatabaseAdmin.updateMemberDatabaseRow, { adminToken, rowId: f.rowId, patch: { displayName: "Changed" } }) },
  { name: "markMemberRowStatus", invoke: (t, f, adminToken) => t.mutation(api.memberDatabaseAdmin.markMemberRowStatus, { adminToken, rowId: f.rowId, status: "inactive" }) },
  { name: "resolveMemberDuplicate", invoke: (t, f, adminToken) => t.mutation(api.memberDatabaseAdmin.resolveMemberDuplicate, { adminToken, canonicalRowId: f.rowId, duplicateRowId: f.duplicateId }) },
  { name: "recordCsvExport", invoke: (t, _, adminToken) => t.mutation(api.memberDatabaseAdmin.recordCsvExport, { adminToken, mode: "all", rowCount: 2 }) },
  { name: "listMemberDatabaseAuditLogs", invoke: (t, _, adminToken) => t.query(api.memberDatabaseAdmin.listMemberDatabaseAuditLogs, { adminToken }) },
  { name: "listPendingMemberClaims", invoke: (t, _, adminToken) => t.query(api.memberLink.listPendingMemberClaims, { adminToken }) },
  { name: "listClaimedMemberRows", invoke: (t, _, adminToken) => t.query(api.memberLink.listClaimedMemberRows, { adminToken }) },
  { name: "listRejectedMemberClaims", invoke: (t, _, adminToken) => t.query(api.memberLink.listRejectedMemberClaims, { adminToken }) },
  { name: "reviewMemberClaim", invoke: (t, f, adminToken) => t.mutation(api.memberLink.reviewMemberClaim, { adminToken, claimId: f.claimId, decision: "approved" }) },
];

async function snapshot(t: Test) {
  return t.run(async (ctx) => Promise.all([
    ctx.db.query("memberImports").collect(), ctx.db.query("memberDatabaseRows").collect(),
    ctx.db.query("memberClaims").collect(), ctx.db.query("memberDatabaseAuditLogs").collect(), ctx.db.query("profiles").collect(),
  ]));
}

describe("Database Member capability parity", () => {
  it.each(operations)("rejects $name without member_database and preserves persisted data", async ({ name, invoke }) => {
    const t = createTest();
    const adminToken = await t.run((ctx) => createTestAdmin(ctx, `database-denied-${name}`, ["member_review"]));
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    await expect(invoke(t, fixture, adminToken)).rejects.toThrow("Tidak memiliki izin 'member_database'.");
    expect(await snapshot(t)).toEqual(before);
  });

  // Session transition table: missing/expired/pending/disabled -> deny, no writes;
  // active granted admin / active superadmin -> authorized workflow below.
  it.each(["missing", "expired", "pending", "disabled"] as const)("rejects invalid %s access at reads and writes", async (state) => {
    const t = createTest();
    const adminToken = "database-invalid-session-token";
    if (state !== "missing") {
      await t.run(async (ctx) => {
        await createTestAdmin(ctx, adminToken, ["member_database"]);
        if (state === "expired") {
          const session = await ctx.db.query("adminSessions").withIndex("by_token", q => q.eq("token", adminToken)).unique();
          await ctx.db.patch(session!._id, { expiresAt: 0 });
        } else {
          const access = (await ctx.db.query("adminAccess").collect())[0];
          await ctx.db.patch(access._id, { status: state });
        }
      });
    }
    const fixture = await seedFixture(t);
    const before = await snapshot(t);
    const code = state === "expired" ? "ADMIN_SESSION_EXPIRED" : "ADMIN_SESSION_INVALID";
    for (const name of ["getMemberDatabaseRowDetail", "reviewMemberClaim"]) {
      await expect(operations.find(operation => operation.name === name)!.invoke(t, fixture, adminToken))
        .rejects.toMatchObject({ data: { code } });
    }
    expect(await snapshot(t)).toEqual(before);
  });

  it.each(["admin", "superadmin"] as const)("preserves import/claim persistence and actor labels for a granted %s", async (role) => {
    const t = createTest();
    const label = `Database ${role}`;
    const adminToken = await t.run(ctx => role === "superadmin"
      ? createTestSuperadmin(ctx, `database-authorized-${role}`, { label })
      : createTestAdmin(ctx, `database-authorized-${role}`, ["member_database"], { label }));
    await expect(t.mutation(api.memberDatabase.generateMemberImportUploadUrl, { adminToken })).resolves.toEqual(expect.any(String));
    const importId = await t.mutation(api.memberDatabase.createMemberImport, { adminToken, fileName: "authorized.csv", source: "csv", rowCount: 2 });
    await t.mutation(api.memberDatabase.addMemberImportRows, { adminToken, importId, rows: [importRow, { ...importRow, rowNumber: 2 }] });
    await t.mutation(api.memberDatabase.finalizeMemberImport, { adminToken, importId, importedCount: 2, duplicateCount: 0, needsReviewCount: 0, invalidCount: 0 });
    await expect(t.query(api.memberDatabase.listMemberImports, { adminToken })).resolves.toEqual([
      expect.objectContaining({ _id: importId, uploadedBy: label, status: "imported", importedCount: 2 }),
    ]);
    const table = await t.query(api.memberDatabase.listMemberDatabaseRows, { adminToken });
    const [row, duplicate] = table.rows;
    expect(table.total).toBe(2);
    await expect(t.query(api.memberDatabase.getMemberDatabaseRowDetail, { adminToken, rowId: row._id })).resolves.toMatchObject({ rawRow: importRow.rawRow, email: importRow.email });
    const page = await t.query(api.memberDatabase.listMemberDatabaseRows, { adminToken, paginationOpts: { cursor: null, numItems: 50 } });
    expect(page.page).toHaveLength(2);
    expect(page.page[0]).not.toHaveProperty("rawRow");
    await expect(t.query(api.memberDatabase.getMemberDatabaseStats, { adminToken })).resolves.toMatchObject({ total: 2, totalImports: 1 });
    await expect(t.query(api.memberDatabaseAdmin.getMemberImportDetail, { adminToken, importId })).resolves.toMatchObject({ uploadedBy: label, status: "imported" });
    await expect(t.query(api.memberDatabaseAdmin.listMemberRowsForExport, { adminToken })).resolves.toMatchObject({ total: 2 });
    const groups = await t.query(api.memberDatabaseAdmin.listDuplicateMemberGroups, { adminToken });
    expect(groups.groups).toHaveLength(1);
    await t.mutation(api.memberDatabaseAdmin.updateMemberDatabaseRow, { adminToken, rowId: row._id, patch: { displayName: "Updated Member" } });
    await t.mutation(api.memberDatabaseAdmin.markMemberRowStatus, { adminToken, rowId: duplicate._id, status: "needs_review" });
    await t.mutation(api.memberDatabaseAdmin.resolveMemberDuplicate, { adminToken, canonicalRowId: row._id, duplicateRowId: duplicate._id });
    await t.mutation(api.memberDatabaseAdmin.recordCsvExport, { adminToken, mode: "all", rowCount: 2 });

    const profileId = await t.run(ctx => ctx.db.insert("profiles", {
      clerkUserId: "member-owner", whatsappName: "", ingameNickname: "", mobileLegendId: "", mainRole: "", currentRank: "",
      participationStatus: "active", allowNotifications: true, calendarConnected: false, registrationMode: "solo", createdAt: 1, updatedAt: 1,
    }));
    const member = t.withIdentity({ subject: "member-owner" });
    const other = t.withIdentity({ subject: "other-owner" });
    const claim = await member.mutation(api.memberLink.requestMemberClaim, { clerkUserId: "spoofed-client", memberDatabaseRowId: row._id });
    const sibling = await other.mutation(api.memberLink.requestMemberClaim, { clerkUserId: "other-owner", memberDatabaseRowId: row._id });
    const rejected = await other.mutation(api.memberLink.requestMemberClaim, { clerkUserId: "other-owner", memberDatabaseRowId: duplicate._id });
    await expect(t.query(api.memberLink.listPendingMemberClaims, { adminToken })).resolves.toHaveLength(3);
    await t.mutation(api.memberLink.reviewMemberClaim, { adminToken, claimId: rejected.claimId, decision: "rejected" });
    await t.mutation(api.memberLink.reviewMemberClaim, { adminToken, claimId: claim.claimId, decision: "approved" });
    await expect(t.run(ctx => ctx.db.get(claim.claimId))).resolves.toMatchObject({ status: "approved", clerkUserId: "member-owner", reviewedBy: label });
    await expect(t.run(ctx => ctx.db.get(sibling.claimId))).resolves.toMatchObject({ status: "rejected", reviewedBy: label });
    await expect(t.run(ctx => ctx.db.get(row._id))).resolves.toMatchObject({ status: "claimed", matchedClerkUserId: "member-owner", matchedProfileId: profileId });
    await expect(t.run(ctx => ctx.db.get(profileId))).resolves.toMatchObject({ whatsappName: "Updated Member", ingameNickname: "db-player", mobileLegendId: "12345678", mainRole: "Mid", currentRank: "Epic" });
    await expect(t.query(api.memberLink.listClaimedMemberRows, { adminToken })).resolves.toMatchObject({ total: 1 });
    await expect(t.query(api.memberLink.listRejectedMemberClaims, { adminToken })).resolves.toHaveLength(2);
    const status = await member.query(api.memberLink.getMyMemberLinkStatus, { clerkUserId: "spoofed-client" });
    expect(status.state).toBe("already_linked");
    if (status.state !== "already_linked") throw new Error("Expected authenticated member linkage");
    expect(status.linkedRow).not.toHaveProperty("phone");
    expect(status.linkedRow).not.toHaveProperty("email");
    expect(status.linkedRow).not.toHaveProperty("rawRow");
    const audit = await t.query(api.memberDatabaseAdmin.listMemberDatabaseAuditLogs, { adminToken });
    for (const action of ["csv_imported", "row_updated", "row_status_changed", "duplicate_resolved", "csv_exported", "claim_approved", "claim_rejected"]) {
      expect(audit.some(log => log.action === action && log.actorLabel === label), action).toBe(true);
    }
    await expect(t.mutation(api.memberDatabase.deleteMemberImport, { adminToken, importId })).resolves.toEqual({ deleted: 2 });
    await expect(t.query(api.memberDatabase.listMemberImports, { adminToken })).resolves.toEqual([]);
    await expect(t.run(ctx => ctx.db.query("memberDatabaseRows").collect())).resolves.toEqual([]);
  });
});
