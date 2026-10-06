// Regression guard for the P0 /admin/database-member crash.
//
// 1) The route file + its admin dashboard link exist.
// 2) Every `anyApi.<module>.<fn>` the route calls maps to an actually
//    exported Convex function — so a renamed/removed backend function
//    can't silently crash the route again.
// 3) The route wraps its content in a local error boundary so a failing
//    section degrades to a contained fallback (never the global error).

import { describe, it, expect } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { databaseMemberImplementationSource } from "./admin-database-member.test-support";

const ROOT = resolve(__dirname, "..", "..");
const routePath = resolve(ROOT, "src/routes/admin_.database-member.tsx");
const routeSrc = readFileSync(routePath, "utf-8");

describe("/admin/database-member route", () => {
  it("the route file exists and is registered in the route tree", () => {
    expect(existsSync(routePath)).toBe(true);
    const tree = readFileSync(resolve(ROOT, "src/routeTree.gen.ts"), "utf-8");
    expect(tree).toContain("database-member");
  });

  it("the admin navigation links to /admin/database-member", () => {
    // The admin sub-nav lives in src/lib/admin-nav.ts (extracted from
    // admin.tsx). The Database Member entry must point to the route.
    const nav = readFileSync(resolve(ROOT, "src/lib/admin-nav.ts"), "utf-8");
    expect(nav).toContain("/admin/database-member");
  });

  it("every anyApi.<module>.<fn> reference resolves to an exported Convex function", () => {
    const refs = [...databaseMemberImplementationSource.matchAll(/anyApi\.([a-zA-Z]+)\.([a-zA-Z]+)/g)].map((m) => ({
      module: m[1],
      fn: m[2],
    }));
    expect(refs.length).toBeGreaterThan(0);

    const moduleCache = new Map<string, string>();
    const moduleSrc = (mod: string): string => {
      if (!moduleCache.has(mod)) {
        const p = resolve(ROOT, `convex/${mod}.ts`);
        moduleCache.set(mod, existsSync(p) ? readFileSync(p, "utf-8") : "");
      }
      return moduleCache.get(mod)!;
    };

    const missing = refs.filter(
      ({ module, fn }) => !new RegExp(`export const ${fn}\\s*=`).test(moduleSrc(module)),
    );
    expect(missing).toEqual([]);
  });

  it("contains local error containment (admin-aware boundary) so failures stay contained", () => {
    expect(routeSrc).toContain("AdminAwareBoundary");
    expect(databaseMemberImplementationSource).toContain("isAdminSessionError");
  });

  it("does NOT pass an unvalidated `_r` cache-buster arg to any Convex query (Convex args validation is strict and rejects unknown fields)", () => {
    expect(databaseMemberImplementationSource).not.toMatch(/_r\s*:/);
  });
});
