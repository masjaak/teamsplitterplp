import { Fragment, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { Link } from "@tanstack/react-router";
import {
  ArrowRight,
  CalendarDays,
  CircleAlert,
  DoorOpen,
  RefreshCw,
  Trophy,
  Users,
} from "lucide-react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { AdminDashboardWidgets } from "@/features/admin/shared/overview/AdminDashboardWidgets";
import { getSupabaseAdminToken } from "@/lib/admin-auth";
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
          <TournamentSummaryCards summary={summary.data} />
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

  return (
    <div className="space-y-6">
      <RouteErrorBoundary
        fallback={(rbRetry) => <TournamentManagementErrorCard onRetry={rbRetry} />}
      >
        <TournamentWidget key={retryKey} adminToken={adminToken} />
      </RouteErrorBoundary>

      <RouteErrorBoundary label="Ringkasan admin">
        <AdminDashboardWidgets />
      </RouteErrorBoundary>
    </div>
  );
}

function TournamentWidget({ adminToken }: { adminToken: string }) {
  const summary = useQuery(anyApi.tournaments.dashboardSummary, { adminToken }) as
    | TournamentSummary
    | undefined;

  return <TournamentSummaryCards summary={summary} />;
}

function TournamentSummaryCards({ summary }: { summary?: TournamentSummary }) {
  const cards = [
    { label: "Active Rooms", value: summary?.activeRooms, icon: DoorOpen },
    { label: "Registration Open", value: summary?.registrationOpen, icon: CalendarDays },
    { label: "Upcoming Tournaments", value: summary?.upcomingTournaments, icon: Trophy },
    { label: "Tournament Participants", value: summary?.participantCount, icon: Users },
    { label: "Needs Attention", value: summary?.needsAttention, icon: CircleAlert },
  ];

  return (
    <Fragment>
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Kompetisi</p>
          <h2 className="mt-1 text-xl font-bold">Tournament Management</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            Participant, format bertahap, standings, bracket, dan match kini dikelola terpisah.
          </p>
        </div>
        <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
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
      </div>

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
        {cards.map(({ label, value, icon: Icon }) => (
          <div
            key={label}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <Icon className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
            <p className="mt-3 text-2xl font-bold">{value ?? "—"}</p>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">{label}</p>
          </div>
        ))}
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
