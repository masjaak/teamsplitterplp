import { BracketBoardView } from "@/components/bracket/BracketBoardView";
import { TeamLogo } from "@/components/ui/team-badge";
import { tournamentMatchesToBracketRows, tournamentParticipantsToPlayers } from "@/lib/tournament-bridge";
import type { TeamIdentity } from "@/lib/branded-teams";

type TournamentBoardContext = {
  bracket: any;
  detail: any;
  activeStage: any;
  activeStageId: string | null;
  selectedTournament: any;
  stageConfig: any;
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

export function renderRoundRobinBoard(context: TournamentBoardContext) {
  const { bracket, detail, activeStageId, selectedTournament } = context;
  const bracketMatches = bracket?.matches ?? [];
  const bracketParticipants = bracket?.participants ?? [];
  const stageStandings = (detail?.standings ?? []).filter(
    (row: any) => row.stageId === activeStageId,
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
    const displayName = nameOf(match, side);
    if (selectedTournament?.participantMode !== "team" || !participant) {
      return <span className="truncate">{displayName}</span>;
    }
    return (
      <span className="flex min-w-0 items-center gap-2">
        <TeamLogo team={participant.teamIdentity ?? displayName} size="sm" />
        <span className="truncate">{displayName}</span>
      </span>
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

      {stageStandings.length > 0 && (
        <div className="overflow-x-auto">
          <h3 className="mb-2 text-sm font-semibold">Standings</h3>
          <table className="w-full min-w-[600px] text-left text-sm">
            <thead>
              <tr>
                {["Rank", "Participant", "Group", "P", "W", "L", "Points", "Diff"].map(
                  (heading) => (
                    <th key={heading} className="border-b border-[var(--line)] px-3 py-2 text-xs">
                      {heading}
                    </th>
                  ),
                )}
              </tr>
            </thead>
            <tbody>
              {stageStandings.map((row: any) => (
                <tr key={`${row.group}-${row.participantId}`}>
                  <td className="px-3 py-2">{row.rank}</td>
                  <td className="px-3 py-2 font-semibold">{row.displayName}</td>
                  <td className="px-3 py-2">{row.group ?? "—"}</td>
                  <td className="px-3 py-2">{row.played}</td>
                  <td className="px-3 py-2">{row.wins}</td>
                  <td className="px-3 py-2">{row.losses}</td>
                  <td className="px-3 py-2">{row.points}</td>
                  <td className="px-3 py-2">{row.scoreDiff}</td>
                </tr>
              ))}
            </tbody>
          </table>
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
                  className="rounded-xl border border-[var(--line)] p-3 text-sm"
                >
                  <p className="text-xs text-[var(--ink-muted)]">
                    {match.group ? `Group ${match.group} · ` : ""}R{match.round} M
                    {match.matchNumber}
                  </p>
                  <div className="mt-3 grid grid-cols-[minmax(0,1fr)_32px] gap-2">
                    {labelOf(match, "A")}
                    <strong className="text-right">{match.scoreA ?? "—"}</strong>
                    {labelOf(match, "B")}
                    <strong className="text-right">{match.scoreB ?? "—"}</strong>
                  </div>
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
  const { bracket, activeStage, activeStageId, selectedTournament } = context;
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
    nextMatchKey: m.nextMatchKey,
    nextSlot: m.nextSlot,
    loserNextMatchKey: m.loserNextMatchKey,
    loserNextSlot: m.loserNextSlot,
  }));
  return (
    <div className="mt-4">
      <div className="mb-3 flex items-center gap-3 text-xs text-[var(--ink-muted)]">
        <span>{bracketParticipants.length} participant</span>
        <span>·</span>
        <span>{bracketMatches.length} match</span>
        <span>·</span>
        <span>{selectedTournament.participantMode}</span>
      </div>
      <BracketBoardView
        matches={tournamentMatchesToBracketRows(
          bridgeMatches,
          participantMap,
          participantIdentityMap,
        )}
        players={tournamentParticipantsToPlayers(bracketParticipants)}
        mode="public"
        entryType={selectedTournament.participantMode}
      />
    </div>
  );
}
