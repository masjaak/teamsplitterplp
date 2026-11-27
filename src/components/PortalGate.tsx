// PortalGate — public-route maintenance overlay.
//
// Renders a full-screen "lagi setup" message when the admin has flipped
// the global portal to "maintenance" via /admin. Only the gated routes
// (homepage `/`, room registration `/room/:code`) opt into this — the
// public bracket view, distribution map, and team detail share routes
// stay open by design (read-only paths that don't conflict with admin
// in-flight edits).
//
// Voice: casual Indonesian + bapak-bapak flavor. Defaults live in
// `src/lib/portal-gate.ts` (PORTAL_DEFAULT_TITLE / PORTAL_DEFAULT_SUBTITLE);
// admins can override per-session via the toggle UI.

import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { lazy, Suspense } from "react";
import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import {
  derivePortalGateState,
  shouldHoldPortalGateWhileLoading,
  shouldShowPortalClosed,
  PORTAL_DEFAULT_TITLE,
  PORTAL_DEFAULT_SUBTITLE,
  type PortalRoute,
  type PortalSettingsLike,
} from "@/lib/portal-gate";

const LazyPortalClosedScreen = lazy(() =>
  import("./PortalClosedScreen").then((m) => ({ default: m.PortalClosedScreen })),
);
export function PortalClosedScreen(props: { title: string; subtitle: string }) {
  return (
    <Suspense
      fallback={<PlpLoadingScreen surface="public" message="Cek status portal dulu Pak..." />}
    >
      <LazyPortalClosedScreen {...props} />
    </Suspense>
  );
}

type PortalGateProps = {
  route: PortalRoute;
  /** When gated, this is rendered IN PLACE OF the children. */
  children: React.ReactNode;
};

export function PortalGate({ route, children }: PortalGateProps) {
  const settings = useQuery(anyApi.settings.getSettings, {}) as
    PortalSettingsLike | null | undefined;

  // While settings are loading, render children — the underlying route
  // already has its own loading state and we don't want a maintenance
  // flash before the actual status is known.
  if (settings === undefined) return <>{children}</>;

  const decision = derivePortalGateState(settings, route);
  if (!decision.gated) return <>{children}</>;

  return <PortalClosedScreen title={decision.title} subtitle={decision.subtitle} />;
}

// ---------------------------------------------------------------------------
// GlobalPortalGate — hotfix: the portal toggle now gates the ENTIRE
// non-admin/non-auth app surface. Mounted once at the app shell around
// the route Outlet(s). Admin (`/admin*`) + auth (`/sign-in*`, `/sign-up*`)
// routes bypass so admin can reopen the portal and users can log in.
// Fails OPEN on loading/missing settings (a settings hiccup must not lock
// everyone out). `pathname` is passed in (no extra router hook here).
// ---------------------------------------------------------------------------

export function GlobalPortalGate({
  pathname,
  children,
}: {
  pathname: string;
  children: React.ReactNode;
}) {
  const settings = useQuery(anyApi.settings.getSettings, {}) as
    PortalSettingsLike | null | undefined;

  // Loading → hold user-facing routes until the canonical setting arrives.
  // This closes the hard-refresh gap where member pages could render before
  // Convex returned `portalStatus: "maintenance"`. Admin/auth bypass routes
  // still render immediately so the portal can always be reopened.
  if (settings === undefined) {
    if (shouldHoldPortalGateWhileLoading(pathname)) {
      return <PlpLoadingScreen surface="public" message="Cek status portal dulu Pak..." />;
    }
    return <>{children}</>;
  }
  if (!shouldShowPortalClosed(pathname, settings)) return <>{children}</>;

  const title = settings?.portalMessage?.trim() || PORTAL_DEFAULT_TITLE;
  const subtitle = settings?.portalSubtext?.trim() || PORTAL_DEFAULT_SUBTITLE;
  return <PortalClosedScreen title={title} subtitle={subtitle} />;
}
