import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const auth = readFileSync("convex/auth.ts", "utf8");
const authSecurityHandlers = [
  "convex/authCredentialHandlers.ts",
  "convex/authAccountHandlers.ts",
  "convex/authAccessHandlers.ts",
]
  .map((path) => readFileSync(path, "utf8"))
  .join("\n");
const authImplementation = `${auth}\n${authSecurityHandlers}`;
const clientAuth = readFileSync("src/lib/admin-auth.ts", "utf8");
const adminsPage = readFileSync(
  "src/features/admin/admin-management/AdminManagementPage.tsx",
  "utf8",
);
const adminInvitations = readFileSync(
  "src/features/admin/admin-management/AdminInvitationSections.tsx",
  "utf8",
);
const adminAccess = readFileSync(
  "src/features/admin/admin-management/AdminAccessManagementSection.tsx",
  "utf8",
);
const adminModel = readFileSync("src/features/admin/admin-management/model.ts", "utf8");
const adminManagementSource = `${adminsPage}\n${adminInvitations}\n${adminAccess}\n${adminModel}`;
const loginGate = readFileSync("src/components/admin/AdminLoginGate.tsx", "utf8");
const legacyGate = readFileSync("src/features/admin/tournaments/LegacyRoomToolsPage.tsx", "utf8");

describe("final Superadmin and invitation auth contract", () => {
  it("removes bootstrap and direct account-provisioning endpoints", () => {
    expect(auth).not.toContain("SUPERADMIN_BOOTSTRAP_PIN");
    expect(auth).not.toContain("bootstrapSuperadmin");
    expect(auth).not.toContain("export const createAdmin =");
    expect(auth).toContain("createAdminInvite");
    expect(auth).toContain("registerAdminWithInvite");
    expect(authImplementation).toContain("requireSuperadmin");
    expect(auth).not.toContain("process.env.ADMIN_PIN");
  });

  it("uses one-time invitation registration instead of a shared PIN", () => {
    expect(clientAuth).toContain("createAdminInvite");
    expect(clientAuth).toContain("registerAdminWithInvite");
    expect(clientAuth).not.toContain("createAdminAccount");
    expect(clientAuth).not.toContain("bootstrapSuperadmin");
    expect(loginGate).toContain("PIN Undangan Admin");
    expect(loginGate).toContain("Daftar Admin");
    expect(legacyGate).not.toContain("PIN master");
    expect(legacyGate).not.toContain("registerAdminAccount");
  });

  it("keeps the owner page focused on invites and access management", () => {
    expect(adminManagementSource).toContain("Buat PIN Undangan Admin");
    expect(adminManagementSource).toContain("Undangan Aktif");
    expect(adminManagementSource).toContain("Hak Akses Admin");
    expect(adminManagementSource).toContain("ADMIN_CAPABILITIES");
    expect(adminManagementSource).not.toContain("Aktifkan Superadmin");
    expect(adminManagementSource).not.toContain("PIN MASTER");
    expect(adminManagementSource).not.toContain("bootstrap");
    expect(adminManagementSource).not.toContain("setupKey");
  });
});
