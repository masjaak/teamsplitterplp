import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const auth = readFileSync("convex/auth.ts", "utf8");
const clientAuth = readFileSync("src/lib/admin-auth.ts", "utf8");
const adminsRoute = readFileSync("src/routes/admin_.admins.tsx", "utf8");
const loginGate = readFileSync("src/components/admin/AdminLoginGate.tsx", "utf8");
const legacyGate = readFileSync("src/features/admin/tournaments/LegacyRoomToolsPage.tsx", "utf8");

describe("final Superadmin and invitation auth contract", () => {
  it("removes bootstrap and direct account-provisioning endpoints", () => {
    expect(auth).not.toContain("SUPERADMIN_BOOTSTRAP_PIN");
    expect(auth).not.toContain("bootstrapSuperadmin");
    expect(auth).not.toContain("export const createAdmin =");
    expect(auth).toContain("createAdminInvite");
    expect(auth).toContain("registerAdminWithInvite");
    expect(auth).toContain("requireSuperadmin");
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
    expect(adminsRoute).toContain("Buat PIN Undangan Admin");
    expect(adminsRoute).toContain("Undangan Aktif");
    expect(adminsRoute).toContain("Hak Akses Admin");
    expect(adminsRoute).toContain("ADMIN_CAPABILITIES");
    expect(adminsRoute).not.toContain("Aktifkan Superadmin");
    expect(adminsRoute).not.toContain("PIN MASTER");
    expect(adminsRoute).not.toContain("bootstrap");
    expect(adminsRoute).not.toContain("setupKey");
  });
});
