import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

// Regression 2026-12-23: `merch.checkout.tsx` nests under `merch.tsx`, which renders no <Outlet />.
// The URL changed but the parent page stayed on screen, so product detail, checkout, order status
// and the tournament player page could never open. Un-nest such a route with a trailing underscore
// on the parent segment (`merch_.checkout.tsx`).
const routes = new URL("../routes/", import.meta.url);
const tree = readFileSync(new URL("../routeTree.gen.ts", import.meta.url), "utf8");
const fileOf = new Map(
  [...tree.matchAll(/import \{ Route as (\w+)RouteImport \} from '\.\/routes\/(.+)'/g)].map((m) => [
    m[1],
    `${m[2]}.tsx`,
  ]),
);
const parents = new Set(
  [...tree.matchAll(/getParentRoute: \(\) => (\w+)Route,/g)].map((m) => m[1]),
);

describe("nested routes", () => {
  it("finds the generated route tree", () => {
    expect(fileOf.size).toBeGreaterThan(40);
  });

  // A route without its own component renders an <Outlet /> by default.
  const withComponent = [...parents].filter((name) =>
    /\bcomponent:/.test(readFileSync(new URL(fileOf.get(name)!, routes), "utf8")),
  );
  it.each(withComponent.length ? withComponent : ["(none)"])(
    "%s renders its child routes",
    (name) => {
      if (name === "(none)") return;
      const source = readFileSync(new URL(fileOf.get(name)!, routes), "utf8");
      expect(source, `${fileOf.get(name)} has child routes but no <Outlet />`).toMatch(
        /<Outlet|component: Outlet\b/,
      );
    },
  );
});
