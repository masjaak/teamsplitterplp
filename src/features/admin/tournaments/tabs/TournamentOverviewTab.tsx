import { Link } from "@tanstack/react-router";
import { ChevronRight, ShieldAlert } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { formatRoomSchedule } from "@/lib/roomTime";
import type { TournamentData } from "../model/types";

export function TournamentOverviewTab({ data }: { data: TournamentData }) {
  const selected = data.participants.filter(
    (participant) => participant.status === "selected",
  ).length;
  const finished = data.matches.filter(
    (match) => match.status === "finished" || match.status === "bye",
  ).length;
  const current =
    data.stages.find((stage) => stage._id === data.tournament.activeStageId) ?? data.stages[0];
  const health =
    data.tournament.status === "ready"
      ? [
          ...data.startReadiness.blockers.map((label) => ({ label, tab: "format" as const })),
          ...data.startReadiness.warnings.map((label) => ({ label, tab: "overview" as const })),
        ]
      : [];
  const cards = [
    [
      "Registration",
      `${data.registration.state}${data.registration.reason ? ` (${data.registration.reason})` : ""}`,
    ],
    [
      data.tournament.participantMode === "team" ? "Selected teams" : "Selected participants",
      data.tournament.registrationPolicy === "squad_v1"
        ? `${selected} / ${data.tournament.squadCapacity ?? "?"} squad`
        : data.tournament.participantMode === "team"
          ? `${selected} team`
          : `${selected} / ${data.room.maxPlayers}`,
    ],
    [
      "Deadline",
      formatRoomSchedule(
        data.room.registrationDeadlineAt ?? data.room.registrationDeadline,
        data.room.timezoneLabel,
      ) ||
        data.room.registrationDeadline ||
        "Tanggal belum ditentukan",
    ],
    [
      "Event",
      formatRoomSchedule(data.room.matchAt ?? "", data.room.timezoneLabel) ||
        `${data.room.matchTime} ${data.room.timezoneLabel ?? "WIB"}`,
    ],
    ["Mode", data.tournament.participantMode],
    ["Current Stage", current?.name ?? "Belum ada"],
    ["Match Progress", `${finished} / ${data.matches.length}`],
  ];

  return (
    <div className="grid gap-5 xl:grid-cols-[minmax(0,2fr)_minmax(280px,1fr)]">
      <section className="grid grid-cols-2 gap-3 lg:grid-cols-3">
        {cards.map(([title, value]) => (
          <div
            key={title}
            className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
          >
            <p className="text-xs text-[var(--ink-muted)]">{title}</p>
            <p className="mt-2 break-words font-semibold capitalize">{value}</p>
          </div>
        ))}
      </section>
      <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
        <div className="flex items-center gap-2">
          <ShieldAlert className="h-4 w-4" />
          <h2 className="font-semibold">Tournament Health</h2>
        </div>
        {health.length === 0 ? (
          <p className="mt-3 text-sm text-emerald-700">
            Tidak ada critical blocker yang terdeteksi.
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {health.map((item) => (
              <li key={item.label}>
                <Link
                  to="/admin/tournaments/$tournamentId"
                  params={{ tournamentId: data.tournament._id }}
                  search={{ tab: item.tab }}
                  className="flex items-center justify-between rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900"
                >
                  {item.label} <ChevronRight className="h-4 w-4" />
                </Link>
              </li>
            ))}
          </ul>
        )}
      </section>
      {data.teamReadiness && (
        <section className="xl:col-span-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h2 className="font-semibold">Team Readiness</h2>
              <p className="mt-1 text-sm text-[var(--ink-muted)]">
                {data.teamReadiness.eligibleParticipantCount} eligible member · team size{" "}
                {data.teamReadiness.requiredTeamSize}
              </p>
            </div>
            <Badge variant={data.teamReadiness.canGenerateBracket ? "default" : "destructive"}>
              {data.teamReadiness.canGenerateBracket ? "Siap" : "Belum siap"}
            </Badge>
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
            <div>
              <dt className="text-[var(--ink-muted)]">Team dipilih</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.selectedTeamCount}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Team lengkap</dt>
              <dd className="mt-1 font-semibold">
                {data.teamReadiness.completeTeamCount}/
                {data.teamReadiness.expectedCompleteTeamCount}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Belum lengkap</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.incompleteTeamCount}</dd>
            </div>
            <div>
              <dt className="text-[var(--ink-muted)]">Belum terassign</dt>
              <dd className="mt-1 font-semibold">{data.teamReadiness.unassignedEligibleCount}</dd>
            </div>
          </dl>
          {data.teamReadiness.blockers.length > 0 && (
            <p className="mt-4 text-sm text-destructive">{data.teamReadiness.blockers[0]}</p>
          )}
        </section>
      )}
    </div>
  );
}
