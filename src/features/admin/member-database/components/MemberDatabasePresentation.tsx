import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Trash2, AlertTriangle, CopyCheck } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { type MemberStatus } from "@/lib/member-import";

export function Stat({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone?: "emerald" | "amber" | "sky" | "rose";
}) {
  const toneClass =
    tone === "emerald"
      ? "text-emerald-600"
      : tone === "amber"
        ? "text-amber-600"
        : tone === "sky"
          ? "text-sky-600"
          : tone === "rose"
            ? "text-rose-600"
            : "text-[var(--ink)]";
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2">
      <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">{label}</p>
      <p className={"text-lg font-bold " + toneClass}>{value}</p>
    </div>
  );
}

function RolloutStat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-lg border border-amber-200 bg-white/70 px-3 py-2">
      <p className="text-[10px] tracking-wider text-amber-800 uppercase">{label}</p>
      <p className="mt-0.5 text-base font-bold text-amber-950">{value}</p>
    </div>
  );
}

export function DetailRow({ label, value }: { label: string; value: React.ReactNode }) {
  return (
    <div className="flex items-start justify-between gap-3">
      <span className="text-xs text-[var(--ink-muted)]">{label}</span>
      <span className="text-right text-[var(--ink)]">{value}</span>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Badges
// ---------------------------------------------------------------------------

export function StatusBadge({ status }: { status: MemberStatus }) {
  const map: Record<MemberStatus, { label: string; cls: string; icon?: React.ReactNode }> = {
    unclaimed: { label: "Unclaimed", cls: "bg-emerald-500/15 text-emerald-700" },
    duplicate: {
      label: "Duplicate",
      cls: "bg-amber-500/15 text-amber-700",
      icon: <CopyCheck className="h-3 w-3" />,
    },
    needs_review: {
      label: "Needs review",
      cls: "bg-sky-500/15 text-sky-700",
      icon: <AlertTriangle className="h-3 w-3" />,
    },
    claimed: { label: "Claimed", cls: "bg-indigo-500/15 text-indigo-700" },
    inactive: { label: "Inactive", cls: "bg-zinc-500/15 text-zinc-600" },
  };
  const meta = map[status];
  return (
    <span
      className={
        "inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[10px] font-semibold " +
        meta.cls
      }
    >
      {meta.icon}
      {meta.label}
    </span>
  );
}

export function InvalidBadge() {
  return (
    <span className="inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-700">
      <Trash2 className="h-3 w-3" /> Skip
    </span>
  );
}

// ---------------------------------------------------------------------------
// Top stats
// ---------------------------------------------------------------------------

export function TopStats() {
  const adminToken = getAdminToken();
  const stats = useQuery(
    anyApi.memberDatabase.getMemberDatabaseStats,
    adminToken ? { adminToken } : "skip",
  ) as
    | {
        total: number;
        unclaimed: number;
        claimed: number;
        duplicate: number;
        duplicateRows: number;
        duplicateStatusRows: number;
        needsReview: number;
        inactive: number;
        totalImports: number;
        pendingClaims: number;
      }
    | undefined;

  const cards: { label: string; value: number; tone?: "emerald" | "amber" | "sky" | "rose" }[] = [
    { label: "Total rows", value: stats?.total ?? 0 },
    { label: "Unclaimed", value: stats?.unclaimed ?? 0, tone: "emerald" },
    { label: "Claimed", value: stats?.claimed ?? 0 },
    { label: "Duplicate", value: stats?.duplicate ?? 0, tone: "amber" },
    { label: "Needs review", value: stats?.needsReview ?? 0, tone: "sky" },
    { label: "Inactive", value: stats?.inactive ?? 0 },
    { label: "Total imports", value: stats?.totalImports ?? 0 },
    { label: "Pending claims", value: stats?.pendingClaims ?? 0, tone: "rose" },
  ];

  return (
    <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {cards.map((c) => (
        <Stat key={c.label} label={c.label} value={c.value} tone={c.tone} />
      ))}
    </div>
  );
}
