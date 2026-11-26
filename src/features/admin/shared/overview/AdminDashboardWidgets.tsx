// Phase 6 — Admin dashboard widgets row.
//
// Compact stat cards rendered above the room management section on
// /admin. Live-reactive via Convex query — admin sees member growth,
// today's RSVP, push subscriber count, and active rooms at a glance.

import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import {
  Calendar,
  CheckCircle2,
  Eye,
  ImageIcon,
  Megaphone,
  MessageSquareText,
  RadioTower,
  Trophy,
  Users,
} from "lucide-react";
import { getCurrentAdminAccess, getSupabaseAdminToken } from "@/lib/admin-auth";
import { formatRelativeTime } from "@/lib/relative-time";
import { adminDashboardStatsArgs } from "@/lib/phase4a-query-activation";
import { HermesOpsCard } from "@/components/admin/HermesOpsCard";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import {
  getSupabaseDevRoomsEnvFromVite,
} from "@/lib/plp-supabase-dev-config";
import { isCanonicalRuntimeEnabled, isSupabaseAdminRuntime } from "@/lib/plp-supabase-admin";
import {
  getSupabaseAdminAnalyticsStats,
  subscribeToSupabaseDevAdminAnalyticsSignal,
  type SupabaseDevAdminAnalyticsStats,
} from "@/lib/plp-supabase-admin-analytics";
import { SupabaseAnalyticsOverview } from "./SupabaseAnalyticsOverview";
import { LegendDot, MiniStat, MultiLineChart, Pill, Widget } from "./DashboardPrimitives";

export type DashboardStats = {
  members: { total: number; newLast30d: number; newLast24h?: number; activeLast24h?: number };
  rooms: { total: number; open: number; closed: number; archived: number };
  brackets: {
    total: number;
    draft: number;
    active: number;
    finished: number;
  };
  todayRsvp: { yes: number; maybe: number; no: number; total: number };
  pushSubscribers: number;
  landingViews?: { total: number | null; today: number; last7d: number; trend7d?: number[] };
  appOpens?: {
    total: number | null;
    last24h: number;
    activeUsersLast24h: number;
    trend7d?: number[];
  };
  trends?: { signedUsers7d: number[]; landingViews7d: number[]; appOpens7d: number[] };
  reviews?: {
    pending: number;
    approvedVisible: number;
    latestPending?: Array<{
      id: string;
      displayName: string;
      publicTag?: string;
      roleLabel: string;
      reviewText: string;
      createdAt: number;
    }>;
  };
  landingAssets?: {
    totalSlots: number;
    activeSlots: number;
    emptySlots: number;
    emptyRequiredSlots?: number;
  };
  activeRoom?: { title: string; roomCode: string; status: string } | null;
  lastAnnouncement: {
    title: string;
    sentAt: number;
    successCount: number;
    recipientCount: number;
  } | null;
};

const EMPTY_STATS: DashboardStats = {
  members: { total: 0, newLast30d: 0, newLast24h: 0, activeLast24h: 0 },
  rooms: { total: 0, open: 0, closed: 0, archived: 0 },
  brackets: { total: 0, draft: 0, active: 0, finished: 0 },
  todayRsvp: { yes: 0, maybe: 0, no: 0, total: 0 },
  pushSubscribers: 0,
  landingViews: { total: 0, today: 0, last7d: 0, trend7d: [0, 0, 0, 0, 0, 0, 0] },
  appOpens: { total: 0, last24h: 0, activeUsersLast24h: 0, trend7d: [0, 0, 0, 0, 0, 0, 0] },
  trends: {
    signedUsers7d: [0, 0, 0, 0, 0, 0, 0],
    landingViews7d: [0, 0, 0, 0, 0, 0, 0],
    appOpens7d: [0, 0, 0, 0, 0, 0, 0],
  },
  reviews: { pending: 0, approvedVisible: 0, latestPending: [] },
  landingAssets: { totalSlots: 0, activeSlots: 0, emptySlots: 0, emptyRequiredSlots: 0 },
  activeRoom: null,
  lastAnnouncement: null,
};

export function AdminDashboardWidgets() {
  const analyticsEnv = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  return isSupabaseAdminRuntime(analyticsEnv) && !isCanonicalRuntimeEnabled(analyticsEnv) ? (
    <SupabaseAdminDashboardWidgets analyticsEnv={analyticsEnv} />
  ) : (
    <ConvexAdminDashboardWidgets />
  );
}

function SupabaseAdminDashboardWidgets({
  analyticsEnv,
}: {
  analyticsEnv: ReturnType<typeof getSupabaseDevRoomsEnvFromVite>;
}) {
  const { token, revision } = useAdminSessionLifecycle();
  const supabaseToken = getSupabaseAdminToken();
  const analyticsEnabled = analyticsEnv.VITE_PLP_SUPABASE_ANALYTICS_EVENTS === "true";
  const [access, setAccess] = useState<AdminAccessSnapshot | null>();
  const [analytics, setAnalytics] = useState<SupabaseDevAdminAnalyticsStats>();
  const [accessError, setAccessError] = useState(false);
  const [analyticsError, setAnalyticsError] = useState(false);
  const [signalRevision, setSignalRevision] = useState(0);

  useEffect(() => {
    if (!supabaseToken) {
      setAccess(null);
      return;
    }
    let active = true;
    setAccess(undefined);
    setAccessError(false);
    void getCurrentAdminAccess()
      .then((current) => active && setAccess(current))
      .catch(() => active && setAccessError(true));
    return () => {
      active = false;
    };
  }, [revision, supabaseToken]);

  useEffect(() => {
    if (!analyticsEnabled) return;
    return subscribeToSupabaseDevAdminAnalyticsSignal(analyticsEnv, () => {
      setSignalRevision((current) => current + 1);
    });
  }, [analyticsEnabled, analyticsEnv]);

  useEffect(() => {
    if (!analyticsEnabled || !hasAdminCapability(access, "dashboard") || !supabaseToken) return;
    let active = true;
    setAnalyticsError(false);
    void getSupabaseAdminAnalyticsStats(analyticsEnv, supabaseToken)
      .then((result) => active && setAnalytics(result))
      .catch(() => active && setAnalyticsError(true));
    return () => {
      active = false;
    };
  }, [access, analyticsEnabled, analyticsEnv, signalRevision, supabaseToken]);

  if (!token || !supabaseToken) return null;
  if (access === undefined && !accessError) {
    return <p role="status" className="text-sm text-[var(--ink-muted)]">Memeriksa akses dashboard…</p>;
  }
  if (accessError || access === null) {
    return <section role="alert" className="soft-card p-5 text-sm">Sesi admin tidak dapat diverifikasi.</section>;
  }
  if (!hasAdminCapability(access, "dashboard")) return null;
  if (!analyticsEnabled) {
    return (
      <section role="status" className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        Ringkasan kompetisi memakai data Supabase. Rincian analytics belum diaktifkan untuk runtime ini.
      </section>
    );
  }
  if (analyticsError) {
    return <section role="alert" className="soft-card p-5 text-sm">Supabase admin analytics are unavailable.</section>;
  }
  if (!analytics) {
    return <p role="status" className="text-sm text-[var(--ink-muted)]">Loading admin analytics…</p>;
  }
  return <SupabaseAnalyticsOverview stats={analytics} />;
}

function ConvexAdminDashboardWidgets() {
  const { token: adminToken } = useAdminSessionLifecycle();
  const convexAccess = useConvexQuery(
    anyApi.auth.getCurrentAdminAccess,
    adminToken ? { adminToken } : "skip",
  ) as AdminAccessSnapshot | null | undefined;
  const canViewDashboard = hasAdminCapability(convexAccess, "dashboard");
  const stats = useConvexQuery(
    anyApi.communityStats.getAdminDashboardStats,
    canViewDashboard
      ? adminDashboardStatsArgs({ adminToken, active: true })
      : "skip",
  ) as DashboardStats | undefined;
  const convexAnalytics = useConvexQuery(
    anyApi.communityStats.getAdminAnalyticsStats,
    canViewDashboard
      ? adminDashboardStatsArgs({ adminToken, active: true })
      : "skip",
  ) as
    | {
        complete: boolean;
        landingViews: DashboardStats["landingViews"];
        appOpens: DashboardStats["appOpens"];
      }
    | undefined;
  const analytics = convexAnalytics;
  const displayedStats = useMemo<DashboardStats>(
    () => ({
      ...(stats ?? EMPTY_STATS),
      landingViews: analytics?.landingViews ?? EMPTY_STATS.landingViews,
      appOpens: analytics?.appOpens ?? EMPTY_STATS.appOpens,
      trends: {
        signedUsers7d: stats?.trends?.signedUsers7d ?? EMPTY_STATS.trends!.signedUsers7d,
        landingViews7d: analytics?.landingViews?.trend7d ?? EMPTY_STATS.trends!.landingViews7d,
        appOpens7d: analytics?.appOpens?.trend7d ?? EMPTY_STATS.trends!.appOpens7d,
      },
    }),
    [analytics, stats],
  );

  if (!adminToken || !canViewDashboard) return null;

  // Loading skeleton — same shape as full render so layout doesn't jump.
  const lastSentRel = displayedStats.lastAnnouncement
    ? formatRelativeTime(displayedStats.lastAnnouncement.sentAt)
    : null;

  const landingViews = displayedStats.landingViews ?? {
    total: 0,
    today: 0,
    last7d: 0,
    trend7d: EMPTY_STATS.trends?.landingViews7d,
  };
  const appOpens = displayedStats.appOpens ?? {
    total: 0,
    last24h: 0,
    activeUsersLast24h: 0,
    trend7d: EMPTY_STATS.trends?.appOpens7d,
  };
  const reviews = displayedStats.reviews ?? { pending: 0, approvedVisible: 0 };
  const landingAssets = displayedStats.landingAssets ?? {
    totalSlots: 0,
    activeSlots: 0,
    emptySlots: 0,
  };

  return (
    <section className="mb-6 space-y-5">
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <Widget
          icon={Users}
          label="Signed-in Users"
          value={displayedStats.members.total}
          sub={
            displayedStats.members.newLast24h && displayedStats.members.newLast24h > 0
              ? `+${displayedStats.members.newLast24h} dalam 24 jam`
              : `${displayedStats.members.newLast30d} baru dalam 30 hari`
          }
          trend={displayedStats.trends?.signedUsers7d ?? EMPTY_STATS.trends!.signedUsers7d}
          tone="ink"
        />
        <Widget
          icon={Eye}
          label="Landing Views"
          value={landingViews.today}
          sub={`${landingViews.last7d} dalam 7 hari · ${landingViews.total ?? "total belum direkonsiliasi"}`}
          trend={landingViews.trend7d ?? displayedStats.trends?.landingViews7d}
          tone="emerald"
        />
        <Widget
          icon={RadioTower}
          label="App Opens"
          value={appOpens.last24h}
          sub={`${appOpens.activeUsersLast24h} active users 24 jam · ${appOpens.total ?? "total belum direkonsiliasi"}`}
          trend={appOpens.trend7d ?? displayedStats.trends?.appOpens7d}
          tone="amber"
        />
        <Link to="/admin/review-approval" className="block">
          <Widget
            icon={MessageSquareText}
            label="Landing Review Pending"
            value={reviews.pending}
            sub="Review testimonial yang menunggu approval landing."
            trend={Array.from({ length: 7 }, () => reviews.pending)}
            tone="ink"
          />
        </Link>
      </div>

      <div className="grid gap-4 xl:grid-cols-[minmax(0,1.35fr)_minmax(340px,0.65fr)]">
        <div className="soft-card p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                Activity Overview
              </p>
              <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Last 7 days</h2>
            </div>
            <div className="flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
              <LegendDot color="#0f2742" label="App opens" />
              <LegendDot color="#2563eb" label="Landing views" />
              <LegendDot color="#047857" label="New users" />
            </div>
          </div>
          <MultiLineChart
            series={[
              { values: displayedStats.trends?.appOpens7d ?? [], color: "#0f2742" },
              { values: displayedStats.trends?.landingViews7d ?? [], color: "#2563eb" },
              { values: displayedStats.trends?.signedUsers7d ?? [], color: "#047857" },
            ]}
          />
        </div>

        <div className="soft-card p-5">
          <div className="flex items-center justify-between gap-3">
            <div>
              <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
                Review Queue
              </p>
              <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
                {reviews.pending} pending
              </h2>
            </div>
            <Link to="/admin/review-approval" className="soft-button-secondary !px-3 !py-2 text-xs">
              Lihat semua
            </Link>
          </div>
          <div className="mt-4 space-y-3">
            {(reviews.latestPending ?? []).length > 0 ? (
              (reviews.latestPending ?? []).map((review) => (
                <div
                  key={review.id}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
                >
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-sm font-semibold text-[var(--ink)]">
                      {review.publicTag ?? review.displayName}
                    </p>
                    <span className="rounded-full bg-amber-500/10 px-2 py-0.5 text-[10px] font-bold text-amber-700">
                      Pending
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] font-semibold text-[var(--ink-muted)]">
                    {review.roleLabel}
                  </p>
                  <p className="mt-2 line-clamp-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    {review.reviewText}
                  </p>
                </div>
              ))
            ) : (
              <p className="rounded-2xl border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-muted)]">
                Tidak ada review pending.
              </p>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <Link to="/admin" className="soft-card block p-4">
          <div className="flex items-center gap-2">
            <Users className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              User Activity
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <MiniStat label="Total" value={displayedStats.members.total} />
            <MiniStat label="24 Jam" value={displayedStats.members.activeLast24h ?? 0} />
            <MiniStat label="30 Hari" value={displayedStats.members.newLast30d} />
          </div>
        </Link>

        <Link to="/admin/landing-assets" className="soft-card block p-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Landing Content Health
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <MiniStat label="Slots" value={landingAssets.totalSlots} />
            <MiniStat label="Active" value={landingAssets.activeSlots} />
            <MiniStat label="Empty" value={landingAssets.emptySlots} />
          </div>
          {landingAssets.emptyRequiredSlots ? (
            <p className="mt-3 text-xs font-semibold text-amber-700">Hero visual belum terisi.</p>
          ) : null}
        </Link>

        <Link to="/admin/team-management" className="soft-card block p-4">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Room Status
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <MiniStat label="Open" value={displayedStats.rooms.open} />
            <MiniStat label="Closed" value={displayedStats.rooms.closed} />
            <MiniStat label="Arsip" value={displayedStats.rooms.archived} />
          </div>
          {displayedStats.activeRoom ? (
            <p className="mt-3 truncate text-xs font-semibold text-[var(--ink-muted)]">
              Aktif: {displayedStats.activeRoom.title}
            </p>
          ) : null}
        </Link>

        <Link to="/admin/bracket-match" className="soft-card block p-4 lg:col-span-1">
          <div className="flex items-center gap-2">
            <Calendar className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Bracket Pipeline
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Pill label={`${displayedStats.brackets.draft} Draft`} tone="ink" />
            <Pill label={`${displayedStats.brackets.active} Aktif`} tone="emerald" />
            <Pill label={`${displayedStats.brackets.finished} Selesai`} tone="amber" />
          </div>
        </Link>

        <div className="soft-card p-4 lg:col-span-1">
          <div className="flex items-center gap-2">
            <CheckCircle2 className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              RSVP Hari Ini
            </p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            <Pill label={`${displayedStats.todayRsvp.yes} Iya`} tone="emerald" />
            <Pill label={`${displayedStats.todayRsvp.maybe} Mungkin`} tone="amber" />
            <Pill label={`${displayedStats.todayRsvp.no} Engga`} tone="ink" />
          </div>
        </div>

        <Link to="/admin/announcements" className="soft-card block p-4 lg:col-span-1">
          <div className="flex items-center gap-2">
            <Megaphone className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Last Announcement
            </p>
          </div>
          {displayedStats.lastAnnouncement ? (
            <>
              <p className="mt-2 truncate text-sm font-bold text-[var(--ink)]">
                {displayedStats.lastAnnouncement.title}
              </p>
              <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
                {lastSentRel} ·{" "}
                <span className="font-semibold text-emerald-700">
                  {displayedStats.lastAnnouncement.successCount}/
                  {displayedStats.lastAnnouncement.recipientCount} delivered
                </span>
              </p>
            </>
          ) : (
            <p className="mt-2 text-sm text-[var(--ink-muted)]">Belum ada announcement dikirim.</p>
          )}
        </Link>

        {hasAdminCapability(convexAccess, "hermes_ops") ? <HermesOpsCard /> : null}
      </div>
    </section>
  );
}
