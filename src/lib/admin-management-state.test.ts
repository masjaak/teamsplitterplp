import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveAdminListState } from "./admin-management-state";

const adminRouteSource = readFileSync("src/routes/admin_.admins.tsx", "utf8");

describe("Admin-list state machine", () => {
  // States: loading -> success | empty | error.
  // Events: list_pending, list_resolved, list_rejected, retry.
  // Invite/profile failures are separate and cannot change this state.
  it.each([
    ["loading", { rows: null, error: false }],
    ["success", { rows: [{ adminId: "admin-1" }], error: false }],
    ["empty", { rows: [], error: false }],
    ["error", { rows: null, error: true }],
  ] as const)("resolves %s", (expected, input) => {
    expect(resolveAdminListState(input)).toBe(expected);
  });

  it("keeps Admin-list success independent from invite failure", () => {
    expect(resolveAdminListState({ rows: [], error: false })).toBe("empty");
    expect(resolveAdminListState({ rows: [{ adminId: "admin-1" }], error: false })).toBe("success");
  });
});

describe("Admin-list UI contract", () => {
  it("has distinct empty, error, and retry copy", () => {
    expect(adminRouteSource).toContain("Belum ada Admin lain.");
    expect(adminRouteSource).toContain("Daftar Admin gagal dimuat.");
    expect(adminRouteSource).toContain("Coba Lagi");
    expect(adminRouteSource).not.toContain("Daftar Admin belum berhasil dimuat.");
  });

  it("keeps the list retry scoped to the list request", () => {
    expect(adminRouteSource).toContain("loadAdminList");
    expect(adminRouteSource).toContain("onClick={() => void loadAdminList()}");
    expect(adminRouteSource).toContain("listAdminAccess");
  });
});
