import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";

const ROOT = resolve(__dirname, "..", "..");
const routeSrc = readFileSync(resolve(ROOT, "src/routes/admin_.database-member.tsx"), "utf-8");

describe("/admin/database-member UI controls", () => {
  it("uses the PLP SoftSelect component instead of native select menus", () => {
    expect(routeSrc).toContain("SoftSelect");
    expect(routeSrc).not.toMatch(/<select\b/);
    expect(routeSrc).not.toMatch(/<option\b/);
  });

  it("keeps Radix Select filter states non-empty with explicit all-value transitions", () => {
    expect(routeSrc).toContain("ALL_FILTER_VALUE");
    expect(routeSrc).toContain("toSelectFilterValue");
    expect(routeSrc).toContain("fromSelectStatusValue");
    expect(routeSrc).toContain("fromSelectImportValue");
  });
});
