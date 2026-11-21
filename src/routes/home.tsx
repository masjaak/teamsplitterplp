// /home — signed-in member app home.
//
// The public landing owns `/`; this route restores the member Home tab
// without sending authenticated users back to the marketing page.

import { Link, createFileRoute } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect, useMemo } from "react";
import { HomeTab } from "@/components/HomeTab";
import { getEffectiveAccessTier } from "@/lib/member-status";
import { useMemberProfileQuery } from "@/lib/use-member-profile-query";
import { formatUnreadBadge, unreadInboxLabel, type UnreadSummary } from "@/lib/notification-center";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";
import { isSupabaseDevAnalyticsEnabled } from "@/lib/plp-supabase-analytics-events";
import { useSupabaseAnalyticsEvent } from "@/features/landing/useSupabaseAnalyticsEvent";

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — Pak Login Pak" }] }),
  component: HomeRoute,
});

function HomeRoute() {
  const { user, isLoaded } = useUser();
  const analyticsEnv = useMemo(
    () => ({
      VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
        string | undefined,
      VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
      VITE_PLP_SUPABASE_ANALYTICS_EVENTS: import.meta.env.VITE_PLP_SUPABASE_ANALYTICS_EVENTS as
        string | undefined,
      VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
      VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
        string | undefined,
    }),
    [],
  );
  const analyticsFromSupabase = isSupabaseDevAnalyticsEnabled(analyticsEnv);
  useSupabaseAnalyticsEvent(
    analyticsFromSupabase,
    analyticsEnv,
    "app_open",
    isLoaded && Boolean(user),
  );
  const profile = useMemberProfileQuery(user?.id, isLoaded && Boolean(user)) as
    { memberStatus?: string | null; moderationStatus?: string | null } | null | undefined;
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (analyticsFromSupabase || !isLoaded || !user || typeof window === "undefined") return;
    const eventId = buildAnalyticsEventId({
      eventType: "app_open",
      path: window.location.pathname,
      sessionId: getAnalyticsSessionId(window.sessionStorage),
    });
    if (!claimAnalyticsEvent(window.sessionStorage, eventId)) return;
    void recordEvent({
      eventType: "app_open",
      path: window.location.pathname,
      eventId,
    }).catch(() => {});
  }, [analyticsFromSupabase, isLoaded, recordEvent, user]);

  if (profile === undefined) {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading...</p>
      </main>
    );
  }

  if (profile && getEffectiveAccessTier(profile) === "pending_review") {
    return <PendingReviewHome />;
  }
  return <HomeTab />;
}

function PendingReviewHome() {
  const summary = useQuery(anyApi.notifications.unreadSummary, {}) as UnreadSummary | undefined;
  const current = summary ?? { count: 0, capped: false };
  const badge = formatUnreadBadge(current);
  return (
    <main className="page-shell calm overflow-x-hidden">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <section className="soft-card p-6 sm:p-8">
          <p className="eyebrow">Verifikasi Member</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--ink)]">
            Akun Masih Dalam Proses Review
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Akses fitur member akan terbuka setelah admin menyetujui pendaftaranmu. Pantau Inbox
            untuk informasi berikutnya.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link
              to="/inbox"
              aria-label={unreadInboxLabel(current)}
              className="soft-button-primary pending-review-cta relative"
            >
              Buka Inbox
              {badge ? (
                <span className="ml-2 inline-flex min-h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-[10px] font-bold leading-none text-white">
                  {badge}
                </span>
              ) : null}
            </Link>
            <Link to="/profile" className="soft-button-secondary pending-review-cta">
              Lihat Profil
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
}
