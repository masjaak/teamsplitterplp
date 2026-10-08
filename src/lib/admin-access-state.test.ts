import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import {
  effectiveAdminRoleLabel,
  hasAdminCapability,
  resolveEffectiveAdminAccess,
  resolveEffectiveAdminCapabilities,
  resolveAdminAccessPageState,
  type AdminAccessSnapshot,
} from "./admin-access-state";

const adminManagementSource = [
  "src/features/admin/admin-management/AdminManagementPage.tsx",
  "src/features/admin/admin-management/AdminProfileSecuritySection.tsx",
  "src/features/admin/admin-management/AdminInvitationSections.tsx",
  "src/features/admin/admin-management/AdminAccessManagementSection.tsx",
].map((path) => readFileSync(path, "utf8")).join("\n");
const adminNavSource = [
  "src/features/admin/shared/shell/AdminShell.tsx",
  "src/features/admin/shared/shell/AdminHeader.tsx",
  "src/features/admin/shared/shell/AdminSidebar.tsx",
  "src/features/admin/shared/shell/AdminSearch.tsx",
  "src/features/admin/shared/shell/AdminNotifications.tsx",
  "src/components/admin/AdminNav.tsx",
].map((path) => readFileSync(path, "utf8")).join("\n");

const access = (overrides: Partial<AdminAccessSnapshot>): AdminAccessSnapshot => ({
  role: null,
  status: null,
  permissions: [],
  ...overrides,
});

describe("admin access page state machine", () => {
  // States: loading | superadmin | regular | pending | waiting | unauthorized.
  // Events: access_loaded, access_changed. There is no bootstrap state.
  it.each([
    ["loading", { loaded: false, access: null }],
    ["superadmin", { loaded: true, access: access({ role: "superadmin", status: "active" }) }],
    ["regular", { loaded: true, access: access({ role: "admin", status: "active" }) }],
    ["pending", { loaded: true, access: access({ role: "admin", status: "pending" }) }],
    ["waiting", { loaded: true, access: access({ role: "admin", status: "disabled" }) }],
    ["unauthorized", { loaded: true, access: null }],
  ] as const)("resolves %s", (expected, input) => {
    expect(resolveAdminAccessPageState(input)).toBe(expected);
  });
});

describe("canonical profile role label", () => {
  it.each([
    ["Superadmin", { role: "superadmin", status: "active" }],
    ["Admin", { role: "admin", status: "active" }],
    ["Akses tidak aktif", { role: "admin", status: "pending" }],
    ["Akses tidak aktif", { role: "admin", status: "disabled" }],
    ["Akses tidak aktif", null],
  ] as const)("resolves %s from canonical access", (expected, access) => {
    expect(effectiveAdminRoleLabel(access && { ...access, permissions: [] })).toBe(expected);
  });

  it("does not claim a role while canonical access is loading", () => {
    expect(effectiveAdminRoleLabel(undefined)).toBe("Memuat…");
  });
});

describe("canonical effective access state machine", () => {
  // States: loading -> superadmin | active_admin | pending | disabled | missing.
  // Events: canonical access query resolves or fails. Non-canonical list failures
  // must not change the resolved state.
  it.each([
    ["loading", undefined, undefined],
    ["missing", null, []],
    ["superadmin", access({ role: "superadmin", status: "active" }), "all"],
    [
      "active_admin",
      access({ role: "admin", status: "active", permissions: ["member_review"] }),
      ["member_review"],
    ],
    ["pending", access({ role: "admin", status: "pending" }), []],
    ["disabled", access({ role: "admin", status: "disabled" }), []],
  ] as const)(
    "resolves %s without using permissions as Superadmin liveness",
    (state, input, capabilities) => {
      expect(resolveEffectiveAdminAccess(input).state).toBe(state);
      expect(resolveEffectiveAdminCapabilities(input)).toEqual(capabilities);
    },
  );

  it("treats active Superadmin with empty permissions as full access", () => {
    const superadmin = access({ role: "superadmin", status: "active", permissions: [] });
    expect(resolveEffectiveAdminCapabilities(superadmin)).toBe("all");
    expect(effectiveAdminRoleLabel(superadmin)).toBe("Superadmin");
    expect(resolveAdminAccessPageState({ loaded: true, access: superadmin })).toBe("superadmin");
  });

  it("checks capability access without authorizing loading or inactive access", () => {
    expect(hasAdminCapability(undefined, "community_settings")).toBe(false);
    expect(
      hasAdminCapability(access({ role: "admin", status: "active" }), "community_settings"),
    ).toBe(false);
    expect(
      hasAdminCapability(
        access({ role: "admin", status: "active", permissions: ["community_settings"] }),
        "community_settings",
      ),
    ).toBe(true);
    expect(
      hasAdminCapability(access({ role: "admin", status: "disabled" }), "community_settings"),
    ).toBe(false);
    expect(
      hasAdminCapability(access({ role: "superadmin", status: "active" }), "community_settings"),
    ).toBe(true);
  });
});

describe("final admin management UI contract", () => {
  it("does not render first-Superadmin bootstrap", () => {
    expect(adminManagementSource).not.toContain("Aktifkan Superadmin");
    expect(adminManagementSource).not.toContain("bootstrap");
  });

  it("keeps Superadmin management and regular-admin navigation separate", () => {
    expect(adminManagementSource).toContain("Buat PIN Undangan Admin");
    expect(adminManagementSource).toContain("PENGATURAN SUPERADMIN");
    expect(adminManagementSource).toContain("Ubah Password");
    expect(adminManagementSource).toContain("Hak Akses Admin");
    expect(adminNavSource).not.toContain("bootstrapAvailable");
    expect(adminNavSource).toContain('"admin_management"');
  });

  it("does not demote canonical access when an admin list read fails", () => {
    expect(adminManagementSource).toContain("loadAdminList");
    expect(adminManagementSource).toContain("adminListError");
    expect(adminManagementSource).toContain("setAdminListError(true)");
  });
});
