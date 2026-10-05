import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const shellFiles = [
  "src/features/admin/shared/shell/AdminShell.tsx",
  "src/features/admin/shared/shell/AdminHeader.tsx",
  "src/features/admin/shared/shell/AdminSidebar.tsx",
  "src/features/admin/shared/shell/AdminSearch.tsx",
  "src/features/admin/shared/shell/AdminNotifications.tsx",
];

describe("admin shell architecture", () => {
  it("keeps the compatibility route shell thin and preserves its public imports", () => {
    const facade = readFileSync("src/components/admin/AdminNav.tsx", "utf8");
    expect(facade.split("\n").length).toBeLessThanOrEqual(250);
    expect(facade).toContain("export { AdminShell, AdminNav }");
  });

  it("keeps shell responsibilities below the normal module size limit", () => {
    for (const path of shellFiles) {
      const source = readFileSync(path, "utf8");
      expect(source.split("\n").length, path).toBeLessThanOrEqual(500);
    }
  });

  it("does not reach into another admin feature from shared shell modules", () => {
    for (const path of shellFiles) {
      const source = readFileSync(path, "utf8");
      for (const [, specifier] of source.matchAll(/from ["']([^"']+)["']/g)) {
        expect(specifier, `${path} imports ${specifier}`).not.toMatch(
          /@\/features\/admin\/(?!shared\/shell\/)/,
        );
        expect(specifier, `${path} imports the compatibility facade`).not.toContain(
          "@/components/admin/AdminNav",
        );
      }
    }
  });
});
