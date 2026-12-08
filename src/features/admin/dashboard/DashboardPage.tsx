import { Fragment, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import { ArrowRight, RefreshCw } from "lucide-react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { AdminDashboardWidgets } from "@/features/admin/shared/overview/AdminDashboardWidgets";
import { getSupabaseAdminToken } from "@/lib/admin-auth";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { useAdminSessionLifecycle } from "@/lib/admin-session-lifecycle";
import { getSupabaseDevRoomsEnvFromVite } from "@/lib/plp-supabase-dev-config";
import {
  callSupabaseAdmin,
  isCanonicalRuntimeEnabled,
  isSupabaseAdminRuntime,
} from "@/lib/plp-supabase-admin";

type TournamentSummary = {
  activeRooms: number;
  registrationOpen: number;
  upcomingTournaments: number;
  participantCount: number;
  needsAttention: number;
};

export function DashboardPage({ adminToken }: { adminToken: string }) {
  const env = getSupabaseDevRoomsEnvFromVite();
  // With the canonical runtime the original dashboard (all widgets) runs on Supabase via plp-runtime.
  return isSupabaseAdminRuntime(env) && !isCanonicalRuntimeEnabled(env) ? (
    <SupabaseDashboardPage />
  ) : (
    <ConvexDashboardPage adminToken={adminToken} />
  );
}

function SupabaseDashboardPage() {
  const [retryKey, setRetryKey] = useState(0);
  const { revision } = useAdminSessionLifecycle();
  const adminToken = getSupabaseAdminToken();
  const env = getSupabaseDevRoomsEnvFromVite();
  const summary = useTanstackQuery({
    queryKey: ["plp", "supabase-admin", "dashboard-summary", revision, retryKey],
    queryFn: () => callSupabaseAdmin<TournamentSummary>(env, "dashboardSummary", {
      adminToken: adminToken!,
    }),
    enabled: Boolean(adminToken),
    retry: false,
  });

  return (
    <div className="space-y-6">
      <RouteErrorBoundary
        fallback={(rbRetry) => <TournamentManagementErrorCard onRetry={rbRetry} />}
      >
        {summary.isError ? (
          <TournamentManagementErrorCard onRetry={() => setRetryKey((key) => key + 1)} />
        ) : (
          <Overview summary={summary.data} />
        )}
      </RouteErrorBoundary>
      <RouteErrorBoundary label="Ringkasan admin">
        <AdminDashboardWidgets />
      </RouteErrorBoundary>
    </div>
  );
}

function ConvexDashboardPage({ adminToken }: { adminToken: string }) {
  const [retryKey, setRetryKey] = useState(0);
  const retry = () => setRetryKey((k) => k + 1);
  // The runtime refetches every mounted query each 30 s; the heavy operational stats
  // (~1,300 rows / ~880 KB per read on 2026-12-08 data) load only when requested.
  const [showOperational, setShowOperational] = useState(false);

  return (
    <div className="space-y-6">
      <RouteErrorBoundary
        fallback={(rbRetry) => <TournamentManagementErrorCard onRetry={rbRetry} />}
      >
        <TournamentWidget key={retryKey} adminToken={adminToken} />
      </RouteErrorBoundary>

      {showOperational ? (
        <RouteErrorBoundary label="Ringkasan admin">
          <AdminDashboardWidgets />
        </RouteErrorBoundary>
      ) : (
        <Button variant="outline" onClick={() => setShowOperational(true)}>
          Tampilkan ringkasan operasional
        </Button>
      )}
    </div>
  );
}

function TournamentWidget({ adminToken }: { adminToken: string }) {
  const summary = useQuery(anyApi.tournaments.dashboardSummary, { adminToken }) as
    | TournamentSummary
    | undefined;
  const access = useQuery(anyApi.auth.getCurrentAdminAccess, { adminToken }) as
    | AdminAccessSnapshot
    | null
    | undefined;
  // The review row links to /admin/review-approval, which is gated by review_approval.
  const canViewReviews =
    hasAdminCapability(access, "dashboard") && hasAdminCapability(access, "review_approval");
  const canViewHermes = hasAdminCapability(access, "hermes_ops");
  // Same query and args as the shell's review badge, so both share one subscription.
  const pendingReviews = useQuery(
    anyApi.publicReviews.pendingCount,
    canViewReviews ? { adminToken } : "skip",
  ) as number | undefined;

  const rows: AttentionRow[] = [];
  const reviewRow = canViewReviews
    ? countedRow(pendingReviews, {
        task: "Review menunggu moderasi",
        unit: "review pending",
        destination: "Moderasi review",
        to: "/admin/review-approval",
      })
    : null;
  if (reviewRow) rows.push(reviewRow);
  if (canViewHermes) {
    rows.push({
      task: "Periksa Hermes",
      context: "Runtime dan delivery",
      destination: "Hermes Ops",
      to: "/admin/hermes",
    });
  }
  return <Overview summary={summary} privateRows={rows} showHermes={canViewHermes} />;
}

type AttentionRow = { task: string; context: string; destination: string; to: string };

// Counted row states: count undefined (loading) → "Memuat…"; 0 → hidden (null); > 0 → "N unit".
function countedRow(
  count: number | undefined,
  row: { task: string; unit: string; destination: string; to: string },
): AttentionRow | null {
  const { unit, ...rest } = row;
  if (count === undefined) return { ...rest, context: "Memuat…" };
  if (count === 0) return null;
  return { ...rest, context: `${count} ${unit}` };
}

// V01.1 Overview (frames m0NmRR 1440, g8sm1 768, D6n2if 390): attention queue, flat figures, links.
function Overview({
  summary,
  privateRows = [],
  showHermes = false,
}: {
  summary?: TournamentSummary;
  privateRows?: AttentionRow[];
  showHermes?: boolean;
}) {
  const draftRow = countedRow(summary?.needsAttention, {
    task: "Turnamen draft",
    unit: "turnamen draft",
    destination: "Tournament Management",
    to: "/admin/tournaments",
  });
  const rows = draftRow ? [...privateRows, draftRow] : privateRows;
  const figures = [
    { label: "Room aktif", value: summary?.activeRooms },
    { label: "Pendaftaran terbuka", value: summary?.registrationOpen },
    { label: "Peserta terdaftar", value: summary?.participantCount },
  ];

  return (
    <Fragment>
      <section aria-labelledby="overview-attention" className="space-y-3">
        <h2 id="overview-attention" className="text-lg font-bold text-[var(--ink)]">
          Perlu perhatian
        </h2>
        {rows.length === 0 ? (
          <p
            role="status"
            className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4 text-sm text-[var(--ink-secondary)]"
          >
            Tidak ada pekerjaan yang menunggu keputusan.
          </p>
        ) : (
          <Fragment>
        <div className="hidden overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] sm:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--surface-frame)] text-xs font-semibold text-[var(--ink-secondary)]">
              <tr>
                <th scope="col" className="px-4 py-3">Pekerjaan</th>
                <th scope="col" className="px-4 py-3">Konteks</th>
                <th scope="col" className="px-4 py-3">Tujuan</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--line)]">
              {rows.map((row) => (
                <tr key={row.to}>
                  <td className="px-4 py-3 font-semibold text-[var(--ink)]">{row.task}</td>
                  <td className="px-4 py-3 text-[var(--ink-secondary)]">{row.context}</td>
                  <td className="px-4 py-3">
                    <Link
                      to={row.to}
                      className="inline-flex min-h-11 items-center rounded-md font-semibold text-[var(--ink)] underline underline-offset-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                    >
                      {row.destination}
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <ul className="divide-y divide-[var(--line)] rounded-xl border border-[var(--line)] bg-[var(--surface)] sm:hidden">
          {rows.map((row) => (
            <li key={row.to} className="space-y-1 p-4">
              <p className="font-semibold text-[var(--ink)]">{row.task}</p>
              <p className="text-sm text-[var(--ink-secondary)]">Konteks · {row.context}</p>
              <p className="text-sm text-[var(--ink-secondary)]">Tujuan · {row.destination}</p>
              <Button asChild variant="outline" className="mt-2 w-full">
                <Link to={row.to}>
                  Lihat detail<span className="sr-only"> {row.destination}</span>
                </Link>
              </Button>
            </li>
          ))}
        </ul>
          </Fragment>
        )}
      </section>

      <div className="space-y-2">
        <ul aria-label="Angka operasional" className="grid gap-6 sm:grid-cols-3">
          {figures.map(({ label, value }) => (
            <li key={label}>
              <p className="text-3xl font-bold tabular-nums text-[var(--ink)]">{value ?? "—"}</p>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">{label}</p>
            </li>
          ))}
        </ul>
        {summary ? (
          <p className="text-xs text-[var(--ink-muted)]">
            {summary.upcomingTournaments} turnamen mendatang
          </p>
        ) : null}
      </div>

      {showHermes ? (
        <div className="space-y-3">
          <div className="rounded-xl bg-[var(--line)]/40 p-4 text-sm">
            <p className="font-semibold text-[var(--ink)]">Status sistem</p>
            <p className="mt-1 text-[var(--ink-secondary)]">
              Heartbeat runtime, koneksi WhatsApp, dan hasil job tetap terpisah.
            </p>
          </div>
          <Button asChild variant="outline" className="w-full sm:w-auto">
            <Link to="/admin/hermes">Buka Hermes Ops</Link>
          </Button>
        </div>
      ) : null}

      <div className="flex w-full flex-col gap-2 sm:flex-row sm:flex-wrap">
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <Link to="/admin/inbox">Inbox admin</Link>
        </Button>
        <Button asChild variant="outline" className="w-full sm:w-auto">
          <Link to="/admin/tournaments/rooms">
            Kelola Room Pendaftaran <ArrowRight />
          </Link>
        </Button>
        <Button asChild className="w-full sm:w-auto">
          <Link to="/admin/tournaments">
            Kelola Tournament <ArrowRight />
          </Link>
        </Button>
      </div>
    </Fragment>
  );
}

function TournamentManagementErrorCard({ onRetry }: { onRetry: () => void }) {
  return (
    <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div>
        <p className="eyebrow">Kompetisi</p>
        <h2 className="mt-1 text-xl font-bold">Tournament Management</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Ringkasan tournament sedang tidak tersedia.
        </p>
      </div>
      <div className="flex gap-3">
        <Button variant="outline" onClick={onRetry}>
          <RefreshCw /> Coba Lagi
        </Button>
        <Button asChild>
          <Link to="/admin/tournaments">
            Buka Tournament <ArrowRight />
          </Link>
        </Button>
        <Button asChild variant="outline">
          <Link to="/admin/tournaments/rooms">
            Kelola Room Pendaftaran <ArrowRight />
          </Link>
        </Button>
      </div>
    </div>
  );
}
