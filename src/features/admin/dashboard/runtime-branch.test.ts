import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

describe("admin dashboard on the canonical runtime", () => {
  it("uses the original Convex dashboard and widgets when VITE_PLP_CONVEX_RUNTIME is enabled", () => {
    for (const file of ["src/features/admin/dashboard/DashboardPage.tsx", "src/features/admin/shared/overview/AdminDashboardWidgets.tsx"]) {
      expect(readFileSync(file, "utf8")).toMatch(/isSupabaseAdminRuntime\([a-zA-Z]+\) && !isCanonicalRuntimeEnabled\([a-zA-Z]+\)/);
    }
  });
});
