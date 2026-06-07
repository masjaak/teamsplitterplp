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
import { Wrench, Coffee } from "lucide-react";
import {
  derivePortalGateState,
  type PortalRoute,
  type PortalSettingsLike,
} from "@/lib/portal-gate";

type PortalGateProps = {
  route: PortalRoute;
  /** When gated, this is rendered IN PLACE OF the children. */
  children: React.ReactNode;
};

export function PortalGate({ route, children }: PortalGateProps) {
  const settings = useQuery(anyApi.settings.getSettings, {}) as
    | PortalSettingsLike
    | null
    | undefined;

  // While settings are loading, render children — the underlying route
  // already has its own loading state and we don't want a maintenance
  // flash before the actual status is known.
  if (settings === undefined) return <>{children}</>;

  const decision = derivePortalGateState(settings, route);
  if (!decision.gated) return <>{children}</>;

  return (
    <main className="page-shell calm flex min-h-[80vh] items-center justify-center">
      <div className="page-frame max-w-xl">
        <div className="soft-card relative overflow-hidden p-8 text-center sm:p-10">
          <BapakBackground />
          <div className="relative">
            <div className="mx-auto mb-5 inline-flex h-16 w-16 items-center justify-center rounded-2xl bg-amber-500/15 text-amber-700">
              <Wrench className="h-8 w-8" aria-hidden />
            </div>
            <p className="eyebrow mb-2">Pak Login Pak · Maintenance</p>
            <h1 className="hero-display-md leading-tight">{decision.title}</h1>
            <div className="mx-auto mt-4 max-w-md space-y-2 text-[15px] text-[var(--ink-secondary)] leading-relaxed">
              {splitIntoSentences(decision.subtitle).map((s, i) => (
                <p key={i}>{s}</p>
              ))}
            </div>

            <div className="mt-6 inline-flex items-center gap-2 rounded-full border border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2 text-xs text-[var(--ink-muted)]">
              <Coffee className="h-3.5 w-3.5" aria-hidden />
              <span>Auto-refresh tiap detik · gak perlu reload</span>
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

/** Subtle decorative pattern — fits the calm theme without screaming. */
function BapakBackground() {
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute inset-0 opacity-[0.04]"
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
