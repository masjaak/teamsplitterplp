// Phase 6 — Pure helper for relative time labels.
// Extracted from AdminDashboardWidgets so it can be unit-tested
// without pulling in the React/Convex/admin-auth import graph.

/**
 * Format a past timestamp as "X menit lalu" / "X jam lalu" / etc.
 * Falls back to "DD MMM" absolute date for >5 weeks.
 *
 * Pure — `Date.now()` is the only external read; pass `nowMs` to
 * make tests deterministic.
 */
export function formatRelativeTime(
  ms: number,
  nowMs: number = Date.now(),
): string {
  const diff = nowMs - ms;
  if (diff < 60_000) return "barusan";
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 60) return `${minutes} menit lalu`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours} jam lalu`;
  const days = Math.floor(hours / 24);
  if (days < 7) return `${days} hari lalu`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} minggu lalu`;
  return new Date(ms).toLocaleDateString("id-ID", {
    day: "numeric",
    month: "short",
  });
}
