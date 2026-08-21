import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const auth = readFileSync("convex/auth.ts", "utf8");
const clientAuth = readFileSync("src/lib/admin-auth.ts", "utf8");
const adminsRoute = readFileSync("src/routes/admin_.admins.tsx", "utf8");
const loginGate = readFileSync("src/components/admin/AdminLoginGate.tsx", "utf8");
const legacyGate = readFileSync(
  "src/features/admin/tournaments/LegacyRoomToolsPage.tsx",
  "utf8",
);

describe("final Superadmin auth contract", () => {
  it("uses the dedicated bootstrap env only in the bootstrap implementation", () => {
    expect(auth).toContain("SUPERADMIN_BOOTSTRAP_PIN");
    expect(auth).toContain("requireSuperadmin");
    expect(auth).not.toContain("process.env.ADMIN_PIN");
    expect(auth).not.toContain("export const registerAdmin");
  });

  it("does not leave a public registration or PIN login UI", () => {
    expect(clientAuth).not.toContain("registerAdminAccount");
    expect(clientAuth).not.toContain("verifyAdminPin");
    expect(loginGate).not.toContain('mode: "pin"');
    expect(loginGate).not.toContain('mode: "register"');
    expect(legacyGate).not.toContain("registerAdminAccount");
    expect(legacyGate).not.toContain("PIN master");
  });

  it("keeps bootstrap copy separate from regular Admin provisioning", () => {
    expect(adminsRoute).toContain("PIN BOOTSTRAP SUPERADMIN");
    expect(adminsRoute).toContain("Masukkan PIN bootstrap");
    expect(adminsRoute).toContain("createAdminAccount");
    expect(adminsRoute).toContain("Buat Admin");
    expect(adminsRoute).toContain("Hak Akses Admin");
    expect(adminsRoute).not.toContain("PIN master");
    expect(adminsRoute).not.toContain("setupKey");
  });

  it("keeps the bootstrap card readable on desktop and stacked on mobile", () => {
    expect(adminsRoute).toContain("lg:max-w-4xl");
    expect(adminsRoute).toContain("lg:grid-cols-[minmax(0,1.35fr)_minmax(17rem,0.65fr)]");
    expect(adminsRoute).toContain("soft-input w-full");
    expect(adminsRoute).toContain("lg:w-fit");
  });
});
