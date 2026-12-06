import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("Neon Admin route ownership", () => {
  it("keeps the recovery alias inside the canonical Admin runtime", () => {
    const root = readFileSync("src/components/root/RootApp.tsx", "utf8");
    const route = readFileSync("src/routes/admin_.recovery.tsx", "utf8");

    expect(root).toContain('pathname === "/admin/recovery" && !neonBackendSelected');
    expect(root).toMatch(/prodCoreCutover\s*&&\s*!neonBackendSelected\s*&&\s*!vercelNeonRuntime/);
    expect(route).toContain('to="/admin/member-verification"');
    expect(route).toContain("section: undefined, view: undefined, claimId: undefined");
  });
});
