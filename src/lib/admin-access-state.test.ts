import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveAdminAccessPageState, type AdminAccessSnapshot } from "./admin-access-state";

const adminRouteSource = readFileSync("src/routes/admin_.admins.tsx", "utf8");
const adminNavSource = readFileSync("src/components/admin/AdminNav.tsx", "utf8");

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

describe("final admin management UI contract", () => {
  it("does not render first-Superadmin bootstrap", () => {
    expect(adminRouteSource).not.toContain("Aktifkan Superadmin");
    expect(adminRouteSource).not.toContain("bootstrap");
  });

  it("keeps Superadmin management and regular-admin navigation separate", () => {
    expect(adminRouteSource).toContain("Buat PIN Undangan Admin");
    expect(adminRouteSource).toContain("Hak Akses Admin");
    expect(adminNavSource).not.toContain("bootstrapAvailable");
    expect(adminNavSource).toContain('"admin_management"');
  });
});
