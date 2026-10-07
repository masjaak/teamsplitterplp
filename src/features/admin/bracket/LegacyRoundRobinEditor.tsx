import { useMemo } from "react";
import { groupByRound, type BracketMatchRow, type RoundRobinStandingRow } from "@/lib/brackets";
import type { Player } from "@/lib/players";
import { BracketMatchCard } from "./LegacyBracketMatchCard";

export function RoundRobinAdminView({
  matches,
  standings,
  players,
  onChanged,
  onResultChanged,
  roomId,
  actorLabel,
}: {
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  players: Player[];
  onChanged: () => void;
  onResultChanged?: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  return (
    <div className="space-y-4">
      <RoundRobinStandingsTable standings={standings} />
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <div key={round} className="soft-card p-4">
            <h3 className="mb-3 text-base font-semibold">Round {round}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {(grouped.get(round) ?? []).map((m) => (
                <BracketMatchCard
                  key={m._id}
                  match={m}
                  players={players}
                  onChanged={onChanged}
                  onResultChanged={onResultChanged}
                  roomId={roomId}
                  actorLabel={actorLabel}
                />
              ))}
            </div>
          </div>
        ))}
    </div>
  );
}

function RoundRobinStandingsTable({
  standings,
}: {
  standings: RoundRobinStandingRow[];
}) {
  if (standings.length === 0) {
    return (
      <div className="soft-card border-dashed p-4 text-sm text-[var(--ink-muted)]">
        Standings belum tersedia.
      </div>
    );
  }
  return (
    <div className="soft-card overflow-x-auto p-4">
      <h3 className="mb-3 text-base font-semibold">Standings</h3>
      <table className="w-full min-w-[560px] text-sm">
        <thead className="text-left text-[11px] uppercase tracking-wider text-[var(--ink-muted)]">
          <tr>
            <th className="py-2 pr-3">Rank</th>
            <th className="py-2 pr-3">Team</th>
            <th className="py-2 pr-3 text-right">P</th>
            <th className="py-2 pr-3 text-right">W</th>
            <th className="py-2 pr-3 text-right">L</th>
            <th className="py-2 pr-3 text-right">Pts</th>
            <th className="py-2 text-right">Diff</th>
          </tr>
        </thead>
        <tbody>
          {standings.map((row) => (
            <tr key={row.teamName} className="border-t border-[var(--line)]">
              <td className="py-2 pr-3 font-semibold">{row.rank}</td>
              <td className="py-2 pr-3 font-medium">{row.teamName}</td>
              <td className="py-2 pr-3 text-right">{row.played}</td>
              <td className="py-2 pr-3 text-right">{row.win}</td>
              <td className="py-2 pr-3 text-right">{row.loss}</td>
              <td className="py-2 pr-3 text-right font-semibold">{row.points}</td>
              <td className="py-2 text-right">{row.scoreDiff}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
