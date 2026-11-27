import "@/styles.css";
import { StrictMode, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Link,
  Outlet,
  RouterProvider,
  useRouterState,
} from "@tanstack/react-router";
import { MobileShell } from "@/components/MobileShell";
import { HomeTab } from "@/components/HomeTab";
import { ProfilePage } from "@/features/profile/ProfilePage";

// Each area registers screens in screens/<area>.tsx:
//   export const screens: Screen[] = [{ path: "/jadwal", component: X, states: ["verified","empty"], bare?: true }]
// `bare` screens render without the member shell (auth/onboarding).
export type Screen = {
  path: string;
  component: ComponentType;
  states?: string[];
  bare?: boolean;
  label?: string;
  /** Concrete URL for param routes, e.g. path "/room/$roomCode", url "/room/R1". */
  url?: string;
};
const areaScreens = Object.values(
  import.meta.glob<{ screens: Screen[] }>("./screens/*.tsx", { eager: true }),
).flatMap((m) => m.screens);
const screens: Screen[] = [
  { path: "/home", component: HomeTab, states: ["verified", "pending", "loading", "empty", "error"] },
  { path: "/profile", component: ProfilePage, states: ["verified", "pending", "loading", "error"] },
  ...areaScreens,
];

const params = new URLSearchParams(location.search);
const path = params.get("path") ?? "/__index";
const state = params.get("state") ?? "verified";
const pendingReview = state === "pending";

// Harness index: every screen × state, so reviewers can reach any representative render.
function HarnessIndex() {
  return (
    <main className="plp-m-page" style={{ maxWidth: 960, margin: "0 auto" }}>
      <h1 className="plp-m-page-title">Member redesign harness</h1>
      <p className="plp-m-body-secondary">Synthetic fixtures only — not authenticated testing.</p>
      <ul className="plp-m-list">
        {screens.map((s) => (
          <li key={s.path} className="plp-m-list-row">
            <span className="plp-m-subheading">{s.label ?? s.path}</span>
            <span className="plp-m-body-secondary">
              {(s.states ?? ["verified"]).map((st) => (
                <a key={st} href={`?state=${st}&path=${encodeURIComponent(s.url ?? s.path)}`} style={{ marginRight: 12 }}>
                  {st}
                </a>
              ))}
            </span>
          </li>
        ))}
      </ul>
    </main>
  );
}

function Frame() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const bare = screens.find((s) => (s.url ?? s.path) === pathname)?.bare;
  if (pathname === "/__index" || bare)
    return (
      <div className="plp-m-scope">
        <Outlet />
      </div>
    );
  return (
    <MobileShell pendingReview={pendingReview}>
      <Outlet />
    </MobileShell>
  );
}

const rootRoute = createRootRoute({ component: Frame, notFoundComponent: () => <Link to="/__index">Harness index</Link> });
const known = new Set(screens.map((s) => s.path));
const fillers = ["/home", "/jadwal", "/map", "/history", "/profile", "/inbox"].filter((p) => !known.has(p));
const routes = [
  createRoute({ getParentRoute: () => rootRoute, path: "/__index", component: HarnessIndex }),
  ...screens.map((s) => createRoute({ getParentRoute: () => rootRoute, path: s.path, component: s.component })),
  ...fillers.map((p) =>
    createRoute({
      getParentRoute: () => rootRoute,
      path: p,
      component: () => <main data-fixture-route={p} style={{ height: 1200 }} />,
    }),
  ),
];
const router = createRouter({
  routeTree: rootRoute.addChildren(routes),
  history: createMemoryHistory({ initialEntries: [params.get("url") ?? path] }),
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
