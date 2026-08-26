import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const memberLink = readFileSync(new URL("./memberLink.ts", import.meta.url), "utf8");
const memberDatabase = readFileSync(new URL("./memberDatabase.ts", import.meta.url), "utf8");
const memberDatabaseAdmin = readFileSync(
  new URL("./memberDatabaseAdmin.ts", import.meta.url),
  "utf8",
);
const databaseMemberRoute = readFileSync(
  new URL("../src/routes/admin_.database-member.tsx", import.meta.url),
  "utf8",
);

describe("database member admin flow wiring", () => {
  it("pending claim query returns only pending claims", () => {
    const start = memberLink.indexOf("export const listPendingMemberClaims");
    const end = memberLink.indexOf(
      "// ---------------------------------------------------------------------------",
      start + 1,
    );
    const source = memberLink.slice(start, end);

    expect(source).toContain('.withIndex("by_status"');
    expect(source).toContain('q.eq("status", "pending")');
  });

  it("claimed member query uses the same status source as the Claimed stat", () => {
    const start = memberLink.indexOf("export const listClaimedMemberRows");
    const end = memberLink.indexOf(
      "// ---------------------------------------------------------------------------",
      start + 1,
    );
    const source = memberLink.slice(start, end);

    expect(memberDatabase).toContain('claimed: byStatus["claimed"] ?? 0');
    expect(source).toContain('.withIndex("by_status"');
    expect(source).toContain('q.eq("status", "claimed")');
    expect(source).not.toContain("clerkUserId:");
  });

  it("rejected claim query returns only rejected claims", () => {
    const start = memberLink.indexOf("export const listRejectedMemberClaims");
    const end = memberLink.indexOf(
      "// ---------------------------------------------------------------------------",
      start + 1,
    );
    const source = memberLink.slice(start, end);

    expect(source).toContain('.withIndex("by_status"');
    expect(source).toContain('q.eq("status", "rejected")');
  });

  it("claim tab renders pending and claimed sections without raw Clerk IDs", () => {
    expect(databaseMemberRoute).toContain("listPendingMemberClaims");
    expect(databaseMemberRoute).toContain("listMemberDatabaseRows");
    expect(databaseMemberRoute).toContain("Pending Claims");
    expect(databaseMemberRoute).toContain("Claimed Members");
    expect(databaseMemberRoute).toContain("Belum ada klaim yang menunggu.");
    expect(databaseMemberRoute).toContain("Belum ada member yang terhubung.");
    expect(databaseMemberRoute).toContain('claimedByDisplayName: "Akun terhubung"');
    expect(databaseMemberRoute).not.toContain("claimedByDisplayName: row.matchedClerkUserId");
  });

  it("approve claim changes the claim to approved and the member row to claimed", () => {
    const start = memberLink.indexOf('if (args.decision === "rejected")');
    const source = memberLink.slice(start);

    expect(source).toContain('status: "claimed"');
    expect(source).toContain("matchedClerkUserId: claim.clerkUserId");
    expect(source).toContain('status: "approved"');
  });

  it("reject claim changes only the claim decision and writes audit", () => {
    const start = memberLink.indexOf('if (args.decision === "rejected")');
    const end = memberLink.indexOf("// Approved", start);
    const source = memberLink.slice(start, end);

    expect(source).toContain('status: "rejected"');
    expect(source).toContain('action: "claim_rejected"');
    expect(source).not.toContain('status: "claimed"');
  });

  it("approve claim, reject claim, and duplicate resolve write audit logs", () => {
    expect(memberLink).toContain('action: "claim_approved"');
    expect(memberLink).toContain('action: "claim_rejected"');
    expect(memberDatabaseAdmin).toContain('action: "duplicate_resolved"');
  });

  it("audit log query returns latest logs and import-history fallback events", () => {
    const start = memberDatabaseAdmin.indexOf("export const listMemberDatabaseAuditLogs");
    const source = memberDatabaseAdmin.slice(start);

    expect(source).toContain('.withIndex("by_createdAt")');
    expect(source).toContain('.order("desc")');
    expect(source).toContain('fallbackSource: "memberImports"');
    expect(source).toContain('action: "csv_imported"');
  });

  it("stats and Duplicate Resolver use safe unresolved duplicate grouping", () => {
    expect(memberDatabase).toContain("buildUnresolvedDuplicateGroups(rows)");
    expect(memberDatabaseAdmin).toContain("buildUnresolvedDuplicateGroups(rows)");
    expect(databaseMemberRoute).toContain("listMemberRowsForExport");
    expect(databaseMemberRoute).toContain("groupDuplicateRows");
    expect(databaseMemberRoute).toContain("Tidak ada duplicate terdeteksi.");
  });

  it("admin-only member data is not exposed through public member link projections", () => {
    const start = memberLink.indexOf("function safeMemberRow");
    const end = memberLink.indexOf(
      "// ---------------------------------------------------------------------------",
      start + 1,
    );
    const source = memberLink.slice(start, end);

    expect(source).toContain("emailMasked");
    expect(source).not.toContain("phone");
    expect(source).not.toContain("rawRow");
  });

  it("never uses the WhatsApp number as a member display name fallback", () => {
    const start = memberLink.indexOf("function safeProfile");
    const end = memberLink.indexOf("// ---------------------------------------------------------------------------", start + 1);
    const source = memberLink.slice(start, end);

    expect(source).toContain("profile.ingameNicknameDisplay?.trim()");
    expect(source).not.toContain("profile.whatsappName?.trim()");
  });

  it("new imports and CSV exports write database-member audit events", () => {
    expect(memberDatabase).toContain('action: "csv_imported"');
    expect(memberDatabaseAdmin).toContain('action: "csv_exported"');
  });
});
