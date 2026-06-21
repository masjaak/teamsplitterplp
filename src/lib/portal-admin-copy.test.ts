// Pins the hotfix copy contract: the admin portal card must communicate
// GLOBAL app-access scope (not "only public routes" / "only room turney").
import { describe, it, expect } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const adminSrc = readFileSync(resolve(__dirname, "..", "routes", "admin.tsx"), "utf-8");

describe("admin portal card copy (global access)", () => {
  it("states global / seluruh app scope", () => {
    expect(adminSrc).toContain("Portal · Global Access");
    expect(adminSrc).toContain("seluruh app PLP");
  });

  it("no longer implies only public routes / only room registration", () => {
    expect(adminSrc).not.toContain("Member bisa akses semua route public.");
    expect(adminSrc).not.toContain("Member bisa registrasi lagi.");
  });
});
