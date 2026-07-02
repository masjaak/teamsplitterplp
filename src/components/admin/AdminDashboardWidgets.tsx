// Phase 6 — Admin dashboard widgets row.
//
// Compact stat cards rendered above the room management section on
// /admin. Live-reactive via Convex query — admin sees member growth,
// today's RSVP, push subscriber count, and active rooms at a glance.

import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import {
  ArrowRight,
  Calendar,
  CheckCircle2,
  DatabaseBackup,
  Eye,
  ImageIcon,
  Megaphone,
  MessageSquareText,
  PlusCircle,
  RadioTower,
  Trophy,
  Upload,
  Users,
} from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { getConvexHttpClient } from "@/lib/convex";
import { formatRelativeTime } from "@/lib/relative-time";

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
  landingViews?: { total: number; today: number; last7d: number; trend7d?: number[] };
  appOpens?: {
    total: number;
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
  landingAssets: { totalSlots: 5, activeSlots: 0, emptySlots: 5, emptyRequiredSlots: 1 },
  activeRoom: null,
  lastAnnouncement: null,
};

export function AdminDashboardWidgets() {
  const adminToken = getAdminToken();
  const stats = useQuery(
    anyApi.communityStats.getAdminDashboardStats,
    adminToken ? { adminToken } : "skip",
  ) as DashboardStats | undefined;
  const [manualStats, setManualStats] = useState<DashboardStats | undefined>();
  const displayedStats = stats ?? manualStats ?? EMPTY_STATS;

  useEffect(() => {
    if (stats) {
      setManualStats(undefined);
      return;
    }
    if (!adminToken) return;
    const t = window.setTimeout(() => {
      const client = getConvexHttpClient();
      if (!client) return;
      client
        .query(anyApi.communityStats.getAdminDashboardStats, {
          adminToken,
        })
        .then((fetched) => setManualStats(fetched as DashboardStats))
        .catch(() => {});
    }, 150);
    return () => {
      window.clearTimeout(t);
    };
  }, [stats, adminToken]);

  if (!adminToken) return null;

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
    totalSlots: 5,
    activeSlots: 0,
    emptySlots: 5,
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
          sub={`${landingViews.last7d} dalam 7 hari · ${landingViews.total} total`}
          trend={landingViews.trend7d ?? displayedStats.trends?.landingViews7d}
          tone="emerald"
        />
        <Widget
          icon={RadioTower}
          label="App Opens"
          value={appOpens.last24h}
          sub={`${appOpens.activeUsersLast24h} active users 24 jam · ${appOpens.total} total`}
          trend={appOpens.trend7d ?? displayedStats.trends?.appOpens7d}
          tone="amber"
        />
        <Link to="/admin/review-approval" className="block">
          <Widget
            icon={MessageSquareText}
            label="Pending Approval"
            value={reviews.pending}
            sub={`${reviews.approvedVisible} approved tampil di landing`}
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
      </div>

      <div className="soft-card p-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Quick Actions
            </p>
            <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Operasi cepat</h2>
          </div>
        </div>
        <div className="mt-4 grid gap-2 sm:grid-cols-2 lg:grid-cols-5">
          <QuickAction to="/admin" icon={PlusCircle} label="Create room" />
          <QuickAction to="/admin/announcements" icon={Megaphone} label="Send announcement" />
          <QuickAction
            to="/admin/review-approval"
            icon={MessageSquareText}
            label="Review approvals"
          />
          <QuickAction to="/admin/landing-assets" icon={Upload} label="Upload landing asset" />
          <QuickAction to="/admin/backup" icon={DatabaseBackup} label="Backup data" />
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

type Tone = "ink" | "emerald" | "amber";

const TONE_STYLES: Record<Tone, { bg: string; text: string; stroke: string; fill: string }> = {
  ink: { bg: "bg-[var(--ink)]/8", text: "text-[var(--ink)]", stroke: "#0f2742", fill: "#0f2742" },
  emerald: {
    bg: "bg-emerald-500/15",
    text: "text-emerald-700",
    stroke: "#047857",
    fill: "#047857",
  },
  amber: {
    bg: "bg-amber-500/15",
    text: "text-amber-700",
    stroke: "#b45309",
    fill: "#b45309",
  },
};

function Widget({
  icon: Icon,
  label,
  value,
  sub,
  trend,
  tone,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: number;
  sub: string;
  trend?: number[];
  tone: Tone;
}) {
  const style = TONE_STYLES[tone];
  return (
    <div className="soft-card flex h-full min-h-[172px] flex-col p-4">
      <div className="flex items-center gap-2">
        <div
          className={
            "inline-flex h-7 w-7 items-center justify-center rounded-lg " +
            style.bg +
            " " +
            style.text
          }
        >
          <Icon className="h-3.5 w-3.5" aria-hidden />
        </div>
        <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
          {label}
        </p>
      </div>
      <p className="mt-2 text-2xl font-bold leading-none text-[var(--ink)]">{value}</p>
      <p className="mt-1.5 min-h-8 text-[11px] leading-snug text-[var(--ink-muted)]">{sub}</p>
      <Sparkline values={trend ?? []} tone={tone} />
    </div>
  );
}

function Sparkline({ values, tone }: { values: number[]; tone: Tone }) {
  const cleanValues = values.length > 0 ? values : [0, 0, 0, 0, 0, 0, 0];
  const hasSignal = cleanValues.some((value) => value > 0);
  const max = Math.max(...cleanValues, 1);
  const min = Math.min(...cleanValues);
  const range = Math.max(max - min, 1);
  const width = 160;
  const height = 52;
  const step = cleanValues.length > 1 ? width / (cleanValues.length - 1) : width;
  const points = cleanValues.map((value, index) => ({
    x: index * step,
    y: hasSignal ? height - 8 - ((value - min) / range) * (height - 18) : height / 2,
  }));
  const linePath = buildSmoothPath(points);
  const areaPath = `${linePath} L ${width},${height - 4} L 0,${height - 4} Z`;
  const style = TONE_STYLES[tone];

  return (
    <div className="mt-auto pt-3">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[52px] w-full text-[var(--ink-muted)]"
        role="img"
        aria-label={hasSignal ? "Trend 7 hari" : "Belum ada data 7 hari"}
        preserveAspectRatio="none"
      >
        <path d={areaPath} fill={style.fill} opacity={hasSignal ? "0.08" : "0"} />
        <path
          d={linePath}
          fill="none"
          stroke={style.stroke}
          strokeWidth="3"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeDasharray={hasSignal ? undefined : "5 6"}
          opacity={hasSignal ? "0.92" : "0.35"}
        />
      </svg>
      {!hasSignal ? (
        <p className="mt-1 text-[10px] font-semibold text-[var(--ink-muted)]">
          Belum ada data 7 hari.
        </p>
      ) : null}
    </div>
  );
}

function MultiLineChart({ series }: { series: Array<{ values: number[]; color: string }> }) {
  const width = 640;
  const height = 220;
  const cleanSeries = series.map((item) => ({
    ...item,
    values: item.values.length > 0 ? item.values : [0, 0, 0, 0, 0, 0, 0],
  }));
  const allValues = cleanSeries.flatMap((item) => item.values);
  const hasSignal = allValues.some((value) => value > 0);
  const max = Math.max(...allValues, 1);
  const min = Math.min(...allValues);
  const range = Math.max(max - min, 1);

  return (
    <div className="mt-5">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className="h-[220px] w-full"
        role="img"
        aria-label={hasSignal ? "Activity overview 7 hari" : "Belum ada activity 7 hari"}
        preserveAspectRatio="none"
      >
        <path d={`M 0 ${height - 26} H ${width}`} stroke="rgba(15,39,66,0.12)" />
        {cleanSeries.map((item, seriesIndex) => {
          const step = item.values.length > 1 ? width / (item.values.length - 1) : width;
          const points = item.values.map((value, index) => ({
            x: index * step,
            y: hasSignal ? height - 28 - ((value - min) / range) * (height - 56) : height / 2,
          }));
          return (
            <path
              key={`${item.color}-${seriesIndex}`}
              d={buildSmoothPath(points)}
              fill="none"
              stroke={item.color}
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              strokeDasharray={hasSignal ? undefined : "6 7"}
              opacity={hasSignal ? 0.9 : 0.35}
            />
          );
        })}
      </svg>
      {!hasSignal ? (
        <p className="mt-2 text-xs font-semibold text-[var(--ink-muted)]">
          Belum ada data activity dalam 7 hari.
        </p>
      ) : null}
    </div>
  );
}

function LegendDot({ color, label }: { color: string; label: string }) {
  return (
    <span className="inline-flex items-center gap-1.5">
      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: color }} />
      {label}
    </span>
  );
}

function QuickAction({
  to,
  icon: Icon,
  label,
}: {
  to: string;
  icon: React.ComponentType<{ className?: string }>;
  label: string;
}) {
  return (
    <Link
      to={to}
      className="inline-flex min-h-12 items-center justify-between gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm font-semibold text-[var(--ink)] hover:border-[var(--ink-muted)]"
    >
      <span className="inline-flex min-w-0 items-center gap-2">
        <Icon className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
        <span className="truncate">{label}</span>
      </span>
      <ArrowRight className="h-4 w-4 shrink-0 text-[var(--ink-muted)]" />
    </Link>
  );
}

function buildSmoothPath(points: Array<{ x: number; y: number }>) {
  if (points.length === 0) return "";
  if (points.length === 1) return `M ${points[0].x},${points[0].y}`;
  const commands = [`M ${points[0].x},${points[0].y}`];
  for (let i = 1; i < points.length; i += 1) {
    const prev = points[i - 1];
    const current = points[i];
    const controlOffset = (current.x - prev.x) / 2;
    commands.push(
      `C ${prev.x + controlOffset},${prev.y} ${current.x - controlOffset},${current.y} ${current.x},${current.y}`,
    );
  }
  return commands.join(" ");
}

function Pill({ label, tone }: { label: string; tone: Tone }) {
  const style = TONE_STYLES[tone];
  return (
    <span
      className={
        "inline-flex items-center rounded-full border border-[var(--line)] px-2.5 py-1 text-xs font-bold " +
        style.bg +
        " " +
        style.text
      }
    >
      {label}
    </span>
  );
}

function MiniStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <p className="text-lg font-bold leading-none text-[var(--ink)]">{value}</p>
      <p className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}
