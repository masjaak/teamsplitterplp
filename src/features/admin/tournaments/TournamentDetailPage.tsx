import { Link } from "@tanstack/react-router";
import { TournamentSquadReviewPanel } from "./participants/TournamentSquadReviewPanel";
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
import { TournamentParticipantsTab } from "./tabs/TournamentParticipantsTab";
import { TournamentSettingsTab } from "./tabs/TournamentSettingsTab";
import { TournamentActivityTab } from "./tabs/TournamentActivityTab";
import { TournamentLifecycleHeader } from "./components/TournamentLifecycleHeader";
import { TournamentFormatTab } from "./tabs/TournamentFormatTab";
import { TournamentReadinessRail } from "./TournamentReadinessRail";
import { TournamentWorkspaceHeader } from "./TournamentWorkspaceHeader";
import { TournamentWorkspaceNavigation, type TournamentTab } from "./TournamentWorkspaceNavigation";
import type { TournamentData } from "./model/types";

export type { TournamentTab } from "./TournamentWorkspaceNavigation";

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
      <div className="space-y-5 font-['PLP_Member_Interface']">
        <TournamentWorkspaceHeader
          name={data.tournament.name}
          roomCode={data.room.roomCode}
          roomTitle={data.room.title}
          participantMode={data.tournament.participantMode}
          formatPreset={data.tournament.formatPreset}
        />
        <TournamentLifecycleHeader data={data} />
        <TournamentReadinessRail data={data} />
        <TournamentWorkspaceNavigation tournamentId={tournamentId} currentTab={tab} />

        {tab === "overview" && <TournamentOverviewTab data={data} />}
        {tab === "participants" &&
          (data.tournament.registrationPolicy === "squad_v1" ? (
            <TournamentSquadReviewPanel tournamentId={tournamentId} />
          ) : (
            <TournamentParticipantsTab data={data} />
          ))}
        {tab === "format" && <TournamentFormatTab data={data} adminToken={adminToken} />}
        {tab === "matches" && <BracketMatchHandoff />}
        {tab === "settings" && (
          <div className="space-y-5" data-ui-role="tournament-lifecycle-workspace">
            <TournamentSettingsTab data={data} adminToken={adminToken} />
            <TournamentActivityTab data={data} adminToken={adminToken} />
          </div>
        )}
        {tab === "activity" && <TournamentActivityTab data={data} adminToken={adminToken} />}
      </div>
    </AdminShell>
  );
}

function BracketMatchHandoff() {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:p-6">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
        Bracket Match
      </p>
      <h2 className="mt-2 text-lg font-semibold">Jadwal dan hasil dikelola di Bracket Match</h2>
      <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
        Match, standings, dan advancement memakai record event yang sama. Buka Bracket Match untuk
        memilih event dan melanjutkan operasi pertandingan.
      </p>
      <Button asChild className="mt-4">
        <Link to="/admin/bracket-match">Buka Bracket Match</Link>
      </Button>
    </section>
  );
}
