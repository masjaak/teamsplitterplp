import { describe, expect, it } from "vitest";
import { databaseMemberImplementationSource as routeSrc } from "./admin-database-member.test-support";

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
