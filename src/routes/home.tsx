// /home — signed-in member app home.
//
// The public landing owns `/`; this route restores the member Home tab
// without sending authenticated users back to the marketing page.

import { Link, createFileRoute } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect } from "react";
import { HomeTab } from "@/components/HomeTab";
import { getEffectiveAccessTier } from "@/lib/member-status";
import {
  formatUnreadBadge,
  unreadInboxLabel,
  type UnreadSummary,
} from "@/lib/notification-center";
import {
  buildAnalyticsEventId,
  claimAnalyticsEvent,
  getAnalyticsSessionId,
} from "@/lib/analytics-dedupe";

export const Route = createFileRoute("/home")({
  head: () => ({ meta: [{ title: "Home — Pak Login Pak" }] }),
  component: HomeRoute,
});

function HomeRoute() {
  const { user, isLoaded } = useUser();
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as
    | {
        memberStatus?: string | null;
        moderationStatus?: string | null;
        needsReviewReason?: string | null;
      }
    | null
    | undefined;
  const recordEvent = useMutation(anyApi.analytics.recordEvent);

  useEffect(() => {
    if (!isLoaded || !user || typeof window === "undefined") return;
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
  }, [isLoaded, recordEvent, user]);

  if (profile === undefined) {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading...</p>
      </main>
    );
  }

  if (profile && getEffectiveAccessTier(profile) === "pending_review") {
    return profile.memberStatus === "needs_review" ? (
      <NeedsReviewHome reason={profile.needsReviewReason} />
    ) : (
      <PendingReviewHome />
    );
  }
  return <HomeTab />;
}

/** The admin is waiting for this member, not the other way around. */
function NeedsReviewHome({ reason }: { reason?: string | null }) {
  return (
    <main className="page-shell calm overflow-x-hidden">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <section className="soft-card p-6 sm:p-8">
          <p className="eyebrow">Verifikasi Member</p>
          <h1 className="mt-1 text-2xl font-bold tracking-tight text-[var(--ink)]">
            Data Kamu Perlu Dicek Lagi
          </h1>
          <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
            {reason ||
              "Admin butuh data tambahan sebelum akses member dibuka. Cek dan submit ulang data lu."}
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link to="/complete-profile" className="soft-button-primary pending-review-cta">
              Lengkapi Data
            </Link>
            <Link to="/inbox" className="soft-button-secondary pending-review-cta">
              Buka Inbox
            </Link>
          </div>
        </section>
      </div>
    </main>
  );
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
            Akses fitur member akan terbuka setelah admin menyetujui pendaftaranmu. Pantau Inbox untuk informasi berikutnya.
          </p>
          <div className="mt-6 grid grid-cols-1 gap-3 sm:grid-cols-2">
            <Link to="/inbox"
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
