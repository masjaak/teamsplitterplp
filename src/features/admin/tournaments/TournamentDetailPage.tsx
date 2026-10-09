import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/admin-auth";
import { TournamentOverviewTab } from "./tabs/TournamentOverviewTab";
import { TournamentMatchesTab } from "./tabs/TournamentMatchesTab";
import { TournamentParticipantsTab } from "./tabs/TournamentParticipantsTab";
import { TournamentSettingsTab } from "./tabs/TournamentSettingsTab";
import { TournamentActivityTab } from "./tabs/TournamentActivityTab";
import { TournamentLifecycleHeader } from "./components/TournamentLifecycleHeader";
import { TournamentFormatTab } from "./tabs/TournamentFormatTab";
import type { TournamentData } from "./model/types";

export type TournamentTab =
  | "overview"
  | "participants"
  | "format"
  | "matches"
  | "settings"
  | "activity";

const TABS: Array<{ key: TournamentTab; label: string }> = [
  { key: "overview", label: "Overview" },
  { key: "participants", label: "Participants" },
  { key: "format", label: "Format & Bracket" },
  { key: "matches", label: "Matches" },
  { key: "settings", label: "Settings" },
  { key: "activity", label: "Activity" },
];

export function TournamentDetailPage({
  tournamentId,
  tab,
}: {
  tournamentId: string;
  tab: TournamentTab;
}) {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  if (!adminToken) {
    return (
      <AdminLoginGate
        pageTitle="Tournament Management"
        onUnlock={() => setAdminToken(getAdminToken())}
      />
    );
  }
  return (
    <RouteErrorBoundary
      fallback={(retry) => (
        <AdminShell currentPath="/admin/tournaments">
          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-center">
            <p className="font-semibold">Detail tournament belum dapat dimuat.</p>
            <p className="mt-2 text-sm text-[var(--ink-muted)]">
              Data tournament tetap aman. Coba muat ulang bagian ini.
            </p>
            <div className="mt-4 flex flex-wrap justify-center gap-2">
              <Button onClick={retry}>Coba Lagi</Button>
              <Button asChild variant="outline">
                <Link to="/admin/tournaments">Kembali ke Tournament Management</Link>
              </Button>
            </div>
          </div>
        </AdminShell>
      )}
    >
      <AdminCapabilityGate capability="tournament_management">
        <TournamentDetailContent adminToken={adminToken} tournamentId={tournamentId} tab={tab} />
      </AdminCapabilityGate>
    </RouteErrorBoundary>
  );
}

function TournamentDetailContent({
  adminToken,
  tournamentId,
  tab,
}: {
  adminToken: string;
  tournamentId: string;
  tab: TournamentTab;
}) {
  const data = useQuery(api.tournaments.getAdmin, {
    adminToken,
    tournamentId: tournamentId as Id<"tournaments">,
  }) as TournamentData | undefined;
  if (!data) {
    return (
      <AdminShell currentPath="/admin/tournaments">
        <p className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-6 text-sm text-[var(--ink-muted)]">
          Memuat tournament…
        </p>
      </AdminShell>
    );
  }
  return (
    <AdminShell
      currentPath="/admin/tournaments"
      title={data.tournament.name}
      subtitle={`Room ${data.room.roomCode} · ${data.room.title}`}
    >
      <div className="space-y-5">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin/tournaments" className="hover:text-[var(--ink)]">
            Tournament Management
          </Link>{" "}
          / {data.tournament.name}
        </nav>
        <TournamentLifecycleHeader data={data} />
        <nav
          aria-label="Tournament detail"
          data-ui-role="tournament-detail-tabs"
          className="overflow-x-auto rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-1"
        >
          <div className="flex min-w-max gap-1">
            {TABS.map((item) => (
              <Button
                key={item.key}
                asChild
                variant={tab === item.key ? "default" : "ghost"}
                aria-current={tab === item.key ? "page" : undefined}
                data-ui-state={tab === item.key ? "active" : "default"}
                className="shrink-0"
              >
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId }}
                  search={{ tab: item.key }}
                >
                  {item.label}
                </Link>
              </Button>
            ))}
          </div>
        </nav>

        {tab === "overview" && <TournamentOverviewTab data={data} />}
        {tab === "participants" && <TournamentParticipantsTab data={data} />}
        {tab === "format" && <TournamentFormatTab data={data} adminToken={adminToken} />}
        {tab === "matches" && <TournamentMatchesTab data={data} />}
        {tab === "settings" && <TournamentSettingsTab data={data} adminToken={adminToken} />}
        {tab === "activity" && <TournamentActivityTab data={data} adminToken={adminToken} />}
      </div>
    </AdminShell>
  );
}
