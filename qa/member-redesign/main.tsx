import "@/styles.css";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import {
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
  RouterProvider,
} from "@tanstack/react-router";
import { MobileShell } from "@/components/MobileShell";
import { HomeTab } from "@/components/HomeTab";
import { ProfilePage } from "@/features/profile/ProfilePage";

const SCREENS: Record<string, () => JSX.Element> = { "/home": HomeTab, "/profile": ProfilePage };

const params = new URLSearchParams(location.search);
const path = params.get("path") ?? "/home";
const pendingReview = params.get("state") === "pending";

const rootRoute = createRootRoute({
  component: () => (
    <MobileShell pendingReview={pendingReview}>
      <Outlet />
    </MobileShell>
  ),
});
const paths = ["/home", "/jadwal", "/map", "/history", "/profile", "/inbox"];
const routes = paths.map((p) =>
  createRoute({
    getParentRoute: () => rootRoute,
    path: p,
    component: SCREENS[p] ?? (() => <main data-fixture-route={p} style={{ height: 1200 }} />),
  }),
);
const router = createRouter({
  routeTree: rootRoute.addChildren(routes),
  history: createMemoryHistory({ initialEntries: [path] }),
});

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <RouterProvider router={router} />
  </StrictMode>,
);
