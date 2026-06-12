// Phase 6 — Admin dashboard widgets row.
//
// Compact stat cards rendered above the room management section on
// /admin. Live-reactive via Convex query — admin sees member growth,
// today's RSVP, push subscriber count, and active rooms at a glance.

import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useEffect, useState } from "react";
import {
  Bell,
  Calendar,
  CheckCircle2,
  Megaphone,
  TrendingUp,
  Trophy,
  Users,
} from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { getConvexClient } from "@/lib/convex";
import { formatRelativeTime } from "@/lib/relative-time";

type DashboardStats = {
  members: { total: number; newLast30d: number };
  rooms: { total: number; open: number; closed: number; archived: number };
  brackets: {
    total: number;
    draft: number;
    active: number;
    finished: number;
  };
  todayRsvp: { yes: number; maybe: number; no: number; total: number };
  pushSubscribers: number;
  lastAnnouncement: {
    title: string;
    sentAt: number;
    successCount: number;
    recipientCount: number;
  } | null;
};

export function AdminDashboardWidgets() {
  const adminToken = getAdminToken();
  const stats = useQuery(
    anyApi.communityStats.getAdminDashboardStats,
    adminToken ? { adminToken } : "skip",
  ) as DashboardStats | undefined;
  const [manualStats, setManualStats] = useState<DashboardStats | undefined>();
  const [slow, setSlow] = useState(false);
  const displayedStats = stats ?? manualStats;

  useEffect(() => {
    if (stats) {
      setManualStats(undefined);
      setSlow(false);
      return;
    }
    if (!adminToken) return;
    const t = window.setTimeout(() => {
      const client = getConvexClient();
      if (!client) return;
      client
        .query(anyApi.communityStats.getAdminDashboardStats, {
          adminToken,
        })
        .then((fetched) => setManualStats(fetched as DashboardStats))
        .catch(() => {});
    }, 150);
    const slowTimer = window.setTimeout(() => setSlow(true), 2500);
    return () => {
      window.clearTimeout(t);
      window.clearTimeout(slowTimer);
    };
  }, [stats, adminToken]);

  if (!adminToken) return null;

  // Loading skeleton — same shape as full render so layout doesn't jump.
  if (!displayedStats) {
    if (slow) {
      return (
        <div className="soft-card mb-6 p-4 text-sm text-[var(--ink-muted)]">
          Widget dashboard belum kebaca dari staging. Panel room tetap bisa dipakai.
        </div>
      );
    }
    return (
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div
            key={i}
            className="soft-card animate-pulse p-4"
            style={{ minHeight: "92px" }}
          >
            <div className="h-3 w-16 rounded bg-[var(--surface-frame)]" />
            <div className="mt-2 h-6 w-20 rounded bg-[var(--surface-frame)]" />
          </div>
        ))}
      </div>
    );
  }

  const lastSentRel = displayedStats.lastAnnouncement
    ? formatRelativeTime(displayedStats.lastAnnouncement.sentAt)
    : null;

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <Widget
        icon={Users}
        label="Members"
        value={displayedStats.members.total}
        sub={
          displayedStats.members.newLast30d > 0
            ? `+${displayedStats.members.newLast30d} dalam 30 hari`
            : "Belum ada member baru"
        }
        tone="ink"
      />
      <Widget
        icon={Trophy}
        label="Rooms"
        value={displayedStats.rooms.total}
        sub={`${displayedStats.rooms.open} open · ${displayedStats.rooms.closed} closed · ${displayedStats.rooms.archived} arsip`}
        tone="emerald"
      />
      <Widget
        icon={CheckCircle2}
        label="RSVP Hari Ini"
        value={displayedStats.todayRsvp.total}
        sub={
          displayedStats.todayRsvp.total > 0
            ? `${displayedStats.todayRsvp.yes} iya · ${displayedStats.todayRsvp.maybe} mungkin · ${displayedStats.todayRsvp.no} engga`
            : "Belum ada respons hari ini"
        }
        tone="amber"
      />
      <Widget
        icon={Bell}
        label="Push Subscribers"
        value={displayedStats.pushSubscribers}
        sub={
          lastSentRel
            ? `Last broadcast ${lastSentRel}`
            : "Belum ada announcement"
        }
        tone="purple"
      />

      {/* Bracket pipeline summary — second row */}
      <div className="soft-card p-4 sm:col-span-2 lg:col-span-2">
        <div className="flex items-center gap-2">
          <Calendar className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
          <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
            Bracket Pipeline
          </p>
        </div>
        <div className="mt-3 flex flex-wrap gap-2">
          <Pill
            label={`${displayedStats.brackets.draft} Draft`}
            tone="ink"
          />
          <Pill
            label={`${displayedStats.brackets.active} Aktif`}
            tone="emerald"
          />
          <Pill
            label={`${displayedStats.brackets.finished} Selesai`}
            tone="amber"
          />
        </div>
      </div>

      {/* Last announcement preview */}
      <div className="soft-card p-4 sm:col-span-2 lg:col-span-2">
        <div className="flex items-center gap-2">
          <Megaphone
            className="h-4 w-4 text-[var(--ink-muted)]"
            aria-hidden
          />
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
          <p className="mt-2 text-sm text-[var(--ink-muted)]">
            Belum ada announcement dikirim.
          </p>
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------

type Tone = "ink" | "emerald" | "amber" | "purple";

const TONE_STYLES: Record<Tone, { bg: string; text: string }> = {
  ink: { bg: "bg-[var(--ink)]/8", text: "text-[var(--ink)]" },
  emerald: { bg: "bg-emerald-500/15", text: "text-emerald-700" },
  amber: { bg: "bg-amber-500/15", text: "text-amber-700" },
  purple: { bg: "bg-purple-500/15", text: "text-purple-700" },
};

function Widget({
  icon: Icon,
  label,
  value,
  sub,
  tone,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: number;
  sub: string;
  tone: Tone;
}) {
  const style = TONE_STYLES[tone];
  return (
    <div className="soft-card p-4">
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
      <p className="mt-2 text-2xl font-bold leading-none text-[var(--ink)]">
        {value}
      </p>
      <p className="mt-1.5 text-[11px] text-[var(--ink-muted)]">{sub}</p>
    </div>
  );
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
