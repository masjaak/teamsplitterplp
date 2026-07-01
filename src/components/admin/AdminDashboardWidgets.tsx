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
  reviews?: { pending: number; approvedVisible: number };
  landingAssets?: { totalSlots: number; activeSlots: number; emptySlots: number };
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
  reviews: { pending: 0, approvedVisible: 0 },
  landingAssets: { totalSlots: 5, activeSlots: 0, emptySlots: 5 },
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
            tone="purple"
          />
        </Link>
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="soft-card p-4">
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
        </div>

        <div className="soft-card p-4">
          <div className="flex items-center gap-2">
            <ImageIcon className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
            <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
              Landing Content
            </p>
          </div>
          <div className="mt-3 grid grid-cols-3 gap-2">
            <MiniStat label="Slots" value={landingAssets.totalSlots} />
            <MiniStat label="Active" value={landingAssets.activeSlots} />
            <MiniStat label="Empty" value={landingAssets.emptySlots} />
          </div>
        </div>

        <div className="soft-card p-4">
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
        </div>

        <div className="soft-card p-4 lg:col-span-1">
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
        </div>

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

        <div className="soft-card p-4 lg:col-span-1">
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
        </div>
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------

type Tone = "ink" | "emerald" | "amber" | "purple";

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
  purple: {
    bg: "bg-purple-500/15",
    text: "text-purple-700",
    stroke: "#6d28d9",
    fill: "#6d28d9",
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
