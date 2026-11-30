import { Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { eligibleMainCount, getNextTournamentAction } from "./TournamentReadinessModel";
import type { TournamentData } from "./model/types";

function stageState(data: TournamentData) {
  return (
    data.stages.find((stage) => stage._id === data.tournament.activeStageId) ?? data.stages[0]
  )?.status;
}

export function TournamentReadinessRail({ data }: { data: TournamentData }) {
  const action = getNextTournamentAction(data);
  const isV2 = data.tournament.registrationPolicy === "solo_v2";
  const eligible = eligibleMainCount(data);
  const target = data.room.maxPlayers;
  const rosterStatus = data.tournament.rosterStatus;
  const stageStatus = stageState(data);
  const selectedCount = data.participants.filter((p) => p.status === "selected").length;
  // Approved squads each own one selected participant, so the squad unit needs no extra query.
  const quotaText =
    data.tournament.registrationPolicy === "squad_v1"
      ? `${selectedCount} / ${data.tournament.squadCapacity ?? "?"} squad disetujui`
      : isV2
        ? `${eligible} / ${target} ${data.tournament.participantMode === "team" ? "eligible players" : "eligible entrants"}`
        : `${data.participants.filter((participant) => participant.status === "selected").length} selected entrants`;
  const waitlistText = `${data.waitlistCandidates.length} ${
    data.waitlistCandidates.length === 1 ? "waiting-list applicant" : "waiting-list applicants"
  }`;
  const rosterText =
    rosterStatus === "locked"
      ? "Roster terkunci"
      : rosterStatus === "review"
        ? "Menunggu tinjauan"
        : isV2
          ? "Belum disiapkan"
          : data.teamReadiness?.canGenerateBracket
            ? "Roster siap"
            : "Belum siap";
  const formatText = stageStatus ? stageStatus.replaceAll("_", " ") : "Belum dikonfigurasi";

  return (
    <section
      aria-labelledby="tournament-readiness-title"
      data-ui-role="tournament-readiness"
      className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
    >
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-center">
        <div>
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--ink-muted)]">
            Langkah berikutnya
          </p>
          <h2 id="tournament-readiness-title" className="mt-1 text-base font-semibold">
            {action.label}
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">{action.description}</p>
        </div>
        <Button asChild variant="outline" className="w-full lg:w-auto">
          {action.tab === "matches" ? (
            <Link to="/admin/bracket-match">{action.label}</Link>
          ) : (
            <Link
              to="/admin/tournaments/$tournamentId"
              params={{ tournamentId: data.tournament._id }}
              search={{ tab: action.tab }}
            >
              {action.label}
            </Link>
          )}
        </Button>
      </div>

      <ol className="mt-4 grid gap-2 sm:grid-cols-3">
        <ReadinessStep
          label="Pendaftaran"
          detail={quotaText}
          supplemental={isV2 ? waitlistText : undefined}
          status={data.registration.state === "open" ? "Dibuka" : "Ditutup"}
          active={data.registration.state === "open"}
        />
        <ReadinessStep
          label="Roster"
          detail={rosterText}
          status={rosterStatus === "locked" ? "Terkunci" : "Berjalan"}
          active={rosterStatus !== "locked"}
        />
        <ReadinessStep
          label="Format & bracket"
          detail={formatText}
          status={stageStatus ? "Disiapkan" : "Belum mulai"}
          active={Boolean(stageStatus && ["active", "published"].includes(stageStatus))}
        />
      </ol>
      {data.teamReadiness?.blockers.length ? (
        <p className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {data.teamReadiness.blockers[0]}
        </p>
      ) : null}
      {data.startReadiness.blockers.length > 0 && data.tournament.status === "ready" ? (
        <p className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50 px-3 py-2 text-sm text-amber-950">
          {data.startReadiness.blockers[0]}
        </p>
      ) : null}
    </section>
  );
}

function ReadinessStep({
  label,
  detail,
  supplemental,
  status,
  active,
}: {
  label: string;
  detail: string;
  supplemental?: string;
  status: string;
  active: boolean;
}) {
  return (
    <li className="min-w-0 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold">{label}</h3>
        <Badge variant={active ? "outline" : "secondary"}>{status}</Badge>
      </div>
      <p className="mt-2 break-words text-sm text-[var(--ink-secondary)]">{detail}</p>
      {supplemental && <p className="mt-1 text-xs text-[var(--ink-muted)]">{supplemental}</p>}
    </li>
  );
}
