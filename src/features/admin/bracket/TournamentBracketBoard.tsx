import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { DoubleElimBoard } from "@/components/bracket/DoubleElimBoard";
import { TeamLogo } from "@/components/ui/team-badge";
import { Button } from "@/components/ui/button";
import {
  tournamentMatchesToBracketRows,
  tournamentParticipantsToPlayers,
  type TournamentParticipantProjection,
} from "@/lib/tournament-bridge";
import type { TeamIdentity } from "@/lib/branded-teams";
import { formatEpochSchedule } from "@/lib/match-schedule";
import { Link } from "@tanstack/react-router";
import { Radio } from "lucide-react";
import { formatKillDiff } from "@/lib/kill-diff";

type RoundRobinStanding = {
  stageId: string;
  participantId: string;
  displayName: string;
  group?: string;
  played: number;
  wins: number;
  losses: number;
  points: number;
  scoreDiff: number;
  killDiff?: number;
  rank: number;
};

// prettier-ignore
const STANDING_HEADINGS = ["Rank", "Participant", "Group", "P", "W", "L", "Points", "Game Diff", "Kill Diff"];

type TournamentBoardContext = {
  bracket: any;
  detail: any;
  activeStage: any;
  activeStageId: string | null;
  selectedTournament: any;
  stageConfig: any;
  onParticipantClick?: (participantId: string) => void;
  onEditMatch?: (matchId: string) => void;
  canEditMatch?: (matchId: string) => boolean;
};

export function renderRoundRobinWarning(context: TournamentBoardContext, matchCount: number) {
  const { activeStage, bracket, selectedTournament, stageConfig } = context;
  if (activeStage?.type !== "round_robin" || matchCount < 400) return null;
  const playerCount =
    (bracket?.participants?.length ?? 0) > 0
      ? bracket!.participants!.length
      : (selectedTournament.participantCount ?? 0);
  const groupCount = stageConfig?.groupCount ?? 1;
  return (
    <div className="rounded-lg border border-[var(--warning)]/40 bg-[var(--warning)]/10 p-4 text-sm">
      <p className="font-semibold text-[var(--warning)]">
        Peringatan: jumlah pertandingan sangat besar
      </p>
      <p className="mt-1 text-[var(--ink-muted)]">
        {playerCount} pemain dalam {groupCount} grup akan menghasilkan{" "}
        {matchCount.toLocaleString("id-ID")} pertandingan. Pastikan ini memang yang diinginkan
        sebelum generate.
      </p>
    </div>
  );
}

/** Stage 1 -> Stage 2 guidance; the server enforces the same gates on confirm/apply. */
function renderNextStepBanner(context: TournamentBoardContext) {
  const { detail, activeStage, activeStageId } = context;
  if (activeStage?.type !== "round_robin" || activeStage.status !== "completed") return null;
  const nextStage = detail?.stages?.find((stage: any) => stage.order === activeStage.order + 1);
  if (!nextStage) return null;
  const qualifiersLocked = (nextStage.participantIds?.length ?? 0) > 0;
  const missing =
    detail?.tournament?.registrationPolicy === "squad_v1"
      ? (detail?.matches ?? []).filter(
          (match: any) =>
            match.stageId === activeStageId &&
            match.status === "finished" &&
            (match.killDiffA === undefined || match.killDiffB === undefined),
        )
      : [];
  const step = qualifiersLocked
    ? `Qualifier sudah dikonfirmasi. Buka Stage ${nextStage.order}: ${nextStage.name} untuk generate, cek pairing, lalu publish.`
    : missing.length > 0
      ? `Langkah berikutnya: isi Kill Diff ${missing.length} match (${missing
          .map((match: any) => `${match.group ? `Group ${match.group} ` : ""}M${match.matchNumber}`)
          .join(", ")}) lewat tombol "Koreksi hasil / Kill Diff".`
      : "Kill Diff lengkap. Langkah berikutnya: Hitung Qualifier → Confirm Advancement di Format & Bracket, lalu generate Stage 2 di sini.";
  return (
    <div
      role="status"
      className="flex flex-col gap-3 rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm sm:flex-row sm:items-center sm:justify-between"
    >
      <p>
        <span className="font-semibold">{activeStage.name} selesai.</span> {step}
      </p>
      {!qualifiersLocked && missing.length === 0 && (
        <Button asChild size="sm" variant="outline" className="shrink-0">
          <Link
            to="/admin/tournaments/$tournamentId"
            params={{ tournamentId: detail.tournament._id }}
            search={{ tab: "format" }}
          >
            Buka Qualifier Preview
          </Link>
        </Button>
      )}
    </div>
  );
}

export function renderRoundRobinBoard(context: TournamentBoardContext) {
  const {
    bracket,
    detail,
    activeStageId,
    selectedTournament,
    onParticipantClick,
    onEditMatch,
    canEditMatch,
  } = context;
  const bracketMatches = bracket?.matches ?? [];
  const bracketParticipants = bracket?.participants ?? [];
  const stageStandings = ((detail?.standings ?? []) as RoundRobinStanding[]).filter(
    (row) => row.stageId === activeStageId,
  );
  // The published bracket omits Kill Diff; read it from the admin match rows.
  const adminMatchById = new Map<string, any>(
    (detail?.matches ?? []).map((match: any) => [match._id, match]),
  );
  const participantMap = new Map<string, { displayName: string; teamIdentity?: TeamIdentity }>(
    bracketParticipants.map((p: any) => [p.participantId, p]),
  );
  const nameOf = (match: any, side: "A" | "B") => {
    const resolved = side === "A" ? match.participantA : match.participantB;
    const id = resolved?.participantId ?? match[`participant${side}Id`];
    if (resolved?.displayName) return resolved.displayName;
    return (id && participantMap.get(id)?.displayName) || "BYE";
  };
  const labelOf = (match: any, side: "A" | "B") => {
    const resolved = side === "A" ? match.participantA : match.participantB;
    const id = resolved?.participantId ?? match[`participant${side}Id`];
    const participant = id ? participantMap.get(id) : undefined;
    const displayName = match.displayName ?? nameOf(match, side);
    if (selectedTournament?.participantMode !== "team" || !participant) {
      return <span className="truncate">{displayName}</span>;
    }
    const label = (
      <span className="flex min-w-0 items-center gap-2">
        <TeamLogo team={participant.teamIdentity ?? displayName} size="sm" />
        <span className="truncate">{displayName}</span>
      </span>
    );
    return onParticipantClick ? (
      <button
        type="button"
        onClick={() => onParticipantClick(id)}
        aria-label={`Lihat roster ${displayName}`}
        className="min-w-0 rounded-md text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[color:var(--ring)]"
      >
        {label}
      </button>
    ) : (
      label
    );
  };
  const sortedMatches = [...bracketMatches].sort((a: any, b: any) => {
    const groupDiff = String(a.group ?? "").localeCompare(String(b.group ?? ""));
    if (groupDiff !== 0) return groupDiff;
    if (a.round !== b.round) return a.round - b.round;
    return (a.matchNumber ?? 0) - (b.matchNumber ?? 0);
  });
  return (
    <div className="mt-4 space-y-4">
      {renderRoundRobinWarning(context, bracketMatches.length)}
      {renderNextStepBanner(context)}

      {stageStandings.length > 0 && (
        <div>
          <h3 className="mb-2 text-sm font-semibold">Standings</h3>
          <div className="hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[600px] text-left text-sm">
              <thead>
                <tr>
                  {STANDING_HEADINGS.map((heading) => (
                    <th key={heading} className="border-b border-[var(--line)] px-3 py-2 text-xs">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {stageStandings.map((row) => (
                  <tr key={`${row.group}-${row.participantId}`}>
                    <td className="px-3 py-2">{row.rank}</td>
                    <td className="px-3 py-2 font-semibold">
                      {labelOf(
                        { participantAId: row.participantId, displayName: row.displayName },
                        "A",
                      )}
                    </td>
                    <td className="px-3 py-2">{row.group ?? "—"}</td>
                    <td className="px-3 py-2">{row.played}</td>
                    <td className="px-3 py-2">{row.wins}</td>
                    <td className="px-3 py-2">{row.losses}</td>
                    <td className="px-3 py-2">{row.points}</td>
                    <td className="px-3 py-2">{row.scoreDiff}</td>
                    <td className="px-3 py-2">{formatKillDiff(row.killDiff ?? 0)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <ol aria-label="Mobile standings" className="mt-2 grid gap-2 sm:hidden">
            {stageStandings.map((row) => (
              <li
                key={`${row.group}-${row.participantId}`}
                className="rounded-xl border border-[var(--line)] p-3"
              >
                <div className="flex min-w-0 items-start gap-3">
                  <span className="rounded-lg bg-[var(--surface-frame)] px-2 py-1 text-sm font-bold">
                    #{row.rank}
                  </span>
                  <div className="min-w-0 flex-1">
                    <div className="truncate font-semibold">
                      {labelOf(
                        { participantAId: row.participantId, displayName: row.displayName },
                        "A",
                      )}
                    </div>
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {row.group ? `Group ${row.group}` : "Round Robin"}
                    </p>
                  </div>
                </div>
                <dl className="mt-3 grid grid-cols-3 gap-2 text-xs">
                  {[
                    ["P", row.played],
                    ["W", row.wins],
                    ["L", row.losses],
                    ["Points", row.points],
                    ["Game Diff", row.scoreDiff],
                    ["Kill Diff", formatKillDiff(row.killDiff ?? 0)],
                  ].map(([label, value]) => (
                    <div key={label} className="min-w-0 rounded-lg bg-[var(--surface-frame)] p-2">
                      <dt className="truncate text-[10px] text-[var(--ink-muted)]">{label}</dt>
                      <dd className="mt-1 font-semibold tabular-nums">{value}</dd>
                    </div>
                  ))}
                </dl>
              </li>
            ))}
          </ol>
        </div>
      )}

      <div>
        <h3 className="mb-2 text-sm font-semibold">Jadwal Stage</h3>
        {sortedMatches.length === 0 ? (
          <p className="text-sm text-[var(--ink-muted)]">Match belum diterapkan.</p>
        ) : (
          <div className="overflow-x-auto">
            <div className="grid min-w-[640px] grid-cols-2 gap-3 lg:grid-cols-3">
              {sortedMatches.map((match: any) => (
                <article
                  key={match._id}
                  className={`relative rounded-xl border border-[var(--line)] p-3 text-sm ${match.broadcast === "live" && match.status !== "finished" ? "ring-2 ring-inset ring-red-600" : ""}`}
                >
                  {match.broadcast === "live" && match.status !== "finished" && (
                    <span
                      className="absolute right-3 top-3 inline-flex items-center gap-1 rounded bg-red-700 px-1.5 text-[10px] font-bold text-white"
                      aria-label="Pertandingan pilihan siaran"
                    >
                      <Radio aria-hidden="true" className="h-3 w-3" /> LIVE
                    </span>
                  )}
                  <p className="pr-16 text-xs text-[var(--ink-muted)]">
                    {match.group ? `Group ${match.group} · ` : ""}R{match.round} M
                    {match.matchNumber}
                  </p>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                    {labelOf(match, "A")}
                    <strong className="text-right">{match.scoreA ?? "—"}</strong>
                    {labelOf(match, "B")}
                    <strong className="text-right">{match.scoreB ?? "—"}</strong>
                  </div>
                  <p className="mt-2 text-xs text-[var(--ink-muted)]">
                    {formatEpochSchedule(match.scheduledAt, detail?.room?.timezoneLabel) ||
                      "Belum dijadwalkan"}
                    {match.scheduleSource === "manual" ? " · Manual" : ""}
                  </p>
                  {match.status === "finished" && adminMatchById.has(match._id) && (
                    <p className="mt-1 text-xs text-[var(--ink-muted)]">
                      {adminMatchById.get(match._id).killDiffA === undefined
                        ? "Kill Diff belum diisi"
                        : `Kill Diff ${formatKillDiff(adminMatchById.get(match._id).killDiffA)} / ${formatKillDiff(adminMatchById.get(match._id).killDiffB)}`}
                    </p>
                  )}
                  {onEditMatch && canEditMatch?.(match._id) && (
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="mt-2 min-h-9"
                      aria-label={`${match.status === "finished" ? "Koreksi" : "Masukkan"} hasil Match ${match.matchNumber}`}
                      onClick={() => onEditMatch(match._id)}
                    >
                      {match.status === "finished" ? "Koreksi hasil / Kill Diff" : "Masukkan hasil"}
                    </Button>
                  )}
                </article>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function renderActiveBoard(context: TournamentBoardContext) {
  const {
    bracket,
    activeStage,
    activeStageId,
    selectedTournament,
    onParticipantClick,
    onEditMatch,
    canEditMatch,
  } = context;
  const bracketMatches = bracket?.matches ?? [];
  const bracketParticipants = bracket?.participants ?? [];
  if (bracket === undefined) {
    return <p className="text-sm text-[var(--ink-muted)]">Memuat bracket…</p>;
  }
  if (activeStage?.type === "round_robin") {
    return renderRoundRobinBoard(context);
  }
  const participantMap = new Map<string, string>(
    bracketParticipants.map((p: any) => [p.participantId, p.displayName]),
  );
  const participantIdentityMap = new Map<string, TeamIdentity | undefined>(
    bracketParticipants.map((p: any) => [p.participantId, p.teamIdentity]),
  );
  const bridgeMatches = bracketMatches.map((m: any) => ({
    _id: m._id,
    stageId: m.stageId ?? activeStageId,
    matchKey: m.matchKey,
    group: m.group,
    bracketSection: m.bracketSection,
    round: m.round,
    matchNumber: m.matchNumber,
    participantAId: m.participantA?.participantId ?? m.participantAId,
    participantBId: m.participantB?.participantId ?? m.participantBId,
    scoreA: m.scoreA,
    scoreB: m.scoreB,
    winnerParticipantId: m.winnerParticipantId,
    status: m.status,
    bestOf: m.bestOf,
    scheduledAt: m.scheduledAt,
    scheduleSource: m.scheduleSource,
    broadcast: m.broadcast,
    nextMatchKey: m.nextMatchKey,
    nextSlot: m.nextSlot,
    loserNextMatchKey: m.loserNextMatchKey,
    loserNextSlot: m.loserNextSlot,
  }));
  const rows = tournamentMatchesToBracketRows(
    bridgeMatches,
    participantMap,
    participantIdentityMap,
  );
  const players = tournamentParticipantsToPlayers(
    bracketParticipants.map(
      (participant: TournamentParticipantProjection & { participantId?: string }) => ({
        ...participant,
        _id: participant.participantId ?? participant._id,
      }),
    ),
  );
  return (
    <div className="mt-4">
      <div className="mb-3 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
        <span>{bracketParticipants.length} participant</span>
        <span>·</span>
        <span>{bracketMatches.length} match</span>
        <span>·</span>
        <span>{selectedTournament.participantMode}</span>
      </div>
      {activeStage?.type === "double_elimination" ? (
        <DoubleElimBoard
          matches={rows}
          players={players}
          mode="admin"
          entryType={selectedTournament.participantMode}
          onParticipantClick={onParticipantClick}
          onEditMatch={onEditMatch}
          canEditMatch={canEditMatch}
          scheduleTz={context.detail?.room?.timezoneLabel}
        />
      ) : (
        <BracketBoardView
          matches={rows}
          players={players}
          mode="admin"
          entryType={selectedTournament.participantMode}
          onParticipantClick={onParticipantClick}
          onEditMatch={onEditMatch}
          canEditMatch={canEditMatch}
          scheduleTz={context.detail?.room?.timezoneLabel}
          suppressLegacyNotice
        />
      )}
    </div>
  );
}
