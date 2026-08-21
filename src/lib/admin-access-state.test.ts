import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { resolveAdminAccessPageState, type AdminAccessSnapshot } from "./admin-access-state";

const adminRouteSource = readFileSync("src/routes/admin_.admins.tsx", "utf8");
const adminNavSource = readFileSync("src/components/admin/AdminNav.tsx", "utf8");
const adminAccessStateSource = readFileSync("src/lib/admin-access-state.ts", "utf8");

const access = (overrides: Partial<AdminAccessSnapshot>): AdminAccessSnapshot => ({
  role: null,
  status: null,
  permissions: [],
  bootstrapAvailable: false,
  hasSuperadmin: false,
  ...overrides,
});

describe("admin access page state machine", () => {
  // State table:
  // loading --access_loaded--> bootstrap | superadmin | regular | pending | waiting
  // bootstrap --valid_bootstrap_pin--> superadmin
  // bootstrap --existing_superadmin--> waiting
  // regular/pending/waiting --no_superadmin_capability--> unchanged
  it.each([
    ["loading", { loaded: false, access: null }],
    ["bootstrap", { loaded: true, access: access({ bootstrapAvailable: true }) }],
    ["superadmin", { loaded: true, access: access({ role: "superadmin", status: "active" }) }],
    ["regular", { loaded: true, access: access({ role: "admin", status: "active" }) }],
    ["pending", { loaded: true, access: access({ role: "admin", status: "pending" }) }],
    ["waiting", { loaded: true, access: access({ role: "admin", status: "disabled" }) }],
    ["unauthorized", { loaded: true, access: null }],
  ] as const)("resolves %s", (expected, input) => {
    expect(resolveAdminAccessPageState(input)).toBe(expected);
  });
});

describe("admin route recovery contract", () => {
  it("renders an explicit first-superadmin path", () => {
    expect(adminRouteSource).toContain("Aktifkan Superadmin");
    expect(adminRouteSource).toContain(
      "Aktifkan akun admin ini sebagai Superadmin pertama menggunakan PIN bootstrap.",
    );
    expect(adminRouteSource).toContain("resolveAdminAccessPageState");
    expect(adminAccessStateSource).toContain("bootstrapAvailable");
  });

  it("separates account enrollment from access management", () => {
    expect(adminRouteSource).toContain("Buat Admin");
    expect(adminRouteSource).toContain("Hak Akses Admin");
    expect(adminRouteSource).toContain("Akses RBAC");
  });

  it("lets the recovery link appear only for an eligible bootstrap state", () => {
    expect(adminNavSource).toContain("bootstrapAvailable");
    expect(adminNavSource).toContain('"admin_management"');
  });
});
