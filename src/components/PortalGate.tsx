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

import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect } from "react";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { motion, useReducedMotion } from "framer-motion";
import { Wrench } from "lucide-react";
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
import {
  useSupabaseDevPortalStatus,
  type SupabaseDevRoomsEnv,
} from "@/lib/plp-supabase-dev-config";
import {
  getSupabaseDevPortalStatus,
  subscribeToSupabaseDevPortalStatus,
  SUPABASE_DEV_PORTAL_STATUS_QUERY_KEY,
} from "@/lib/plp-supabase-public-portal";

function usePortalSettings(subscribe = false): PortalSettingsLike | null | undefined {
  const env: SupabaseDevRoomsEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_PORTAL_STATUS: import.meta.env.VITE_PLP_SUPABASE_PORTAL_STATUS as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
  const stagingSupabase = useSupabaseDevPortalStatus(env);
  const queryClient = useQueryClient();
  const convexSettings = useConvexQuery(
    anyApi.settings.getSettings,
    stagingSupabase ? "skip" : {},
  ) as PortalSettingsLike | null | undefined;
  const supabaseSettings = useTanstackQuery({
    queryKey: SUPABASE_DEV_PORTAL_STATUS_QUERY_KEY,
    queryFn: () => getSupabaseDevPortalStatus(env),
    enabled: stagingSupabase,
    retry: false,
  });
  useEffect(() => {
    if (!stagingSupabase || !subscribe) return;
    return subscribeToSupabaseDevPortalStatus(env, () => {
      void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PORTAL_STATUS_QUERY_KEY });
    });
  }, [
    env.VITE_SUPABASE_URL,
    env.VITE_SUPABASE_PUBLISHABLE_KEY,
    queryClient,
    stagingSupabase,
    subscribe,
  ]);
  if (stagingSupabase && supabaseSettings.isError) throw supabaseSettings.error;
  return stagingSupabase ? supabaseSettings.data : convexSettings;
}

type PortalGateProps = {
  route: PortalRoute;
  /** When gated, this is rendered IN PLACE OF the children. */
  children: React.ReactNode;
};

export function PortalGate({ route, children }: PortalGateProps) {
  const settings = usePortalSettings();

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
  const settings = usePortalSettings(true);

  // Loading → hold user-facing routes until the canonical setting arrives.
  // This closes the hard-refresh gap where member pages could render before
  // Convex returned `portalStatus: "maintenance"`. Admin/auth bypass routes
  // still render immediately so the portal can always be reopened.
  if (settings === undefined) {
    if (shouldHoldPortalGateWhileLoading(pathname)) {
      return <PlpLoadingScreen message="Cek status portal dulu Pak..." />;
    }
    return <>{children}</>;
  }
  if (!shouldShowPortalClosed(pathname, settings)) return <>{children}</>;

  const title = settings?.portalMessage?.trim() || PORTAL_DEFAULT_TITLE;
  const subtitle = settings?.portalSubtext?.trim() || PORTAL_DEFAULT_SUBTITLE;
  return <PortalClosedScreen title={title} subtitle={subtitle} />;
}

// Shared closed / maintenance screen — used by the per-route PortalGate
// and the whole-app GlobalPortalGate so there is ONE maintenance UI.
export function PortalClosedScreen({ title, subtitle }: { title: string; subtitle: string }) {
  return (
    <main className="page-shell calm flex min-h-[80vh] items-center justify-center">
      <div className="page-frame max-w-xl">
        <div className="soft-card relative overflow-hidden p-8 text-center sm:p-10">
          <BapakBackground />
          <div className="relative">
            <MaintenanceIcon />
            <p className="eyebrow mb-2">Pak Login Pak · Maintenance</p>
            <h1 className="hero-display-md leading-tight">
              <AnimatedTitle text={title} />
            </h1>
            <div className="mx-auto mt-4 max-w-md space-y-1.5 text-[15px] leading-relaxed text-[var(--ink-secondary)]">
              {splitIntoSentences(subtitle).map((s, i) => (
                <p key={i} className="text-balance">
                  {s}
                </p>
              ))}
            </div>

            <div className="mt-6 inline-flex max-w-full items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2 text-xs text-[var(--ink-muted)]">
              <CoffeeSteaming />
              <span className="text-balance">Auto-refresh tiap detik, gak perlu reload</span>
            </div>

            <p className="mt-8 text-xs text-[var(--ink-muted)]">
              Kalau urgent banget, hubungi admin di grup WhatsApp ya Pak.
            </p>
          </div>
        </div>
      </div>
    </main>
  );
}

/** Bouncy, faux-3D wrench tile with a breathing ground shadow. */
function MaintenanceIcon() {
  const reduce = useReducedMotion();
  return (
    <div className="mx-auto mb-5 flex w-16 flex-col items-center">
      <motion.div
        animate={reduce ? undefined : { y: [0, -10, 0], rotate: [-3, 3, -3] }}
        transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
        className="inline-flex h-16 w-16 items-center justify-center rounded-2xl text-amber-800"
        style={{
          background: "linear-gradient(145deg, #fdebc9 0%, #f6c66a 55%, #eaa83f 100%)",
          boxShadow:
            "0 12px 22px -8px rgba(180,120,20,0.55), inset 0 2px 3px rgba(255,255,255,0.75), inset 0 -4px 6px rgba(160,100,15,0.3)",
        }}
      >
        <Wrench className="h-8 w-8 drop-shadow-[0_2px_2px_rgba(120,70,10,0.35)]" aria-hidden />
      </motion.div>
      <motion.div
        aria-hidden
        animate={reduce ? undefined : { scaleX: [1, 0.6, 1], opacity: [0.4, 0.18, 0.4] }}
        transition={{ duration: 1.9, repeat: Infinity, ease: "easeInOut" }}
        className="mt-2 h-1.5 w-10 rounded-[100%] bg-amber-900/40 blur-[3px]"
      />
    </div>
  );
}

/**
 * Coffee icon (lucide "coffee" geometry) where ONLY the built-in steam
 * strokes are animated — a thin, staggered flicker so the existing
 * squiggles look like they're gently steaming.
 */
function CoffeeSteaming() {
  return (
    <svg
      width="14"
      height="14"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
      className="shrink-0"
    >
      {/* Cup — static. */}
      <path d="M16 8a1 1 0 0 1 1 1v8a4 4 0 0 1-4 4H7a4 4 0 0 1-4-4V9a1 1 0 0 1 1-1h14a4 4 0 1 1 0 8h-1" />
      {/* Steam — the only animated part. */}
      <path className="plp-steam-svg" style={{ animationDelay: "0s" }} d="M6 2v2" />
      <path className="plp-steam-svg" style={{ animationDelay: "0.5s" }} d="M10 2v2" />
      <path className="plp-steam-svg" style={{ animationDelay: "1s" }} d="M14 2v2" />
    </svg>
  );
}

/**
 * Renders a title, animating any trailing run of dots ("...") as a
 * sequential loading-ellipsis pulse. Non-dot text renders normally.
 */
function AnimatedTitle({ text }: { text: string }) {
  // Match a trailing run of dots OR the ellipsis char "…" (U+2026,
  // which is what PORTAL_DEFAULT_TITLE actually uses).
  const match = text.match(/^([\s\S]*?)([.\u2026]+)\s*$/);
  if (!match) return <>{text}</>;
  const [, head, trailing] = match;
  // Normalize "…" into three dots so it animates like literal "...".
  const dots = trailing.replace(/\u2026/g, "...");
  return (
    <>
      {head}
      {dots.split("").map((d, i) => (
        <span key={i} className="plp-dot" style={{ animationDelay: `${i * 0.18}s` }}>
          {d}
        </span>
      ))}
    </>
  );
}

/** Subtle decorative pattern — fits the calm theme without screaming. */
function BapakBackground() {
  return (
    <div
      aria-hidden
      className="plp-dots-anim pointer-events-none absolute inset-0 opacity-[0.04]"
      style={{
        backgroundImage:
          "radial-gradient(circle at 20% 10%, var(--ink) 1px, transparent 1px), radial-gradient(circle at 80% 70%, var(--ink) 1px, transparent 1px)",
        backgroundSize: "40px 40px, 60px 60px",
      }}
    />
  );
}

/**
 * Split a subtitle string into sentences for paragraph rendering.
 * Keeps each sentence terminator attached. Falls back to single
 * paragraph when there's no clear boundary, so short messages still
 * render cleanly. Trailing punctuation kept; empty fragments dropped.
 */
function splitIntoSentences(text: string): string[] {
  const trimmed = text.trim();
  if (trimmed.length === 0) return [];
  // Match runs of "...sentence terminator + space" with the terminator
  // included on the LEFT side, so each chunk ends with its punctuation.
  const parts = trimmed
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
  return parts.length > 0 ? parts : [trimmed];
}
