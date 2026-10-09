import { useMemo } from "react";
import { TeamBadge } from "@/components/ui/team-badge";
import { groupByRound, type BracketMatchRow, type RoundRobinStandingRow } from "@/lib/brackets";

export function RoundRobinEmbeddedPublic({
  matches,
  standings,
  onTeamClick,
}: {
  matches: BracketMatchRow[];
  standings: RoundRobinStandingRow[];
  onTeamClick: (teamName: string) => void;
}) {
  const grouped = useMemo(() => groupByRound(matches), [matches]);
  const identityByName = useMemo(() => {
    const identities = new Map<string, NonNullable<BracketMatchRow["teamAIdentity"]>>();
    for (const match of matches) {
      if (match.teamAName && match.teamAIdentity)
        identities.set(match.teamAName, match.teamAIdentity);
      if (match.teamBName && match.teamBIdentity)
        identities.set(match.teamBName, match.teamBIdentity);
    }
    return identities;
  }, [matches]);
  return (
    <div className="mt-3 space-y-3">
      <div className="soft-card overflow-x-auto">
        <h3 className="text-sm font-semibold text-[var(--ink)]">Standings</h3>
        <table className="mt-3 w-full min-w-[520px] text-sm">
          <thead className="text-left text-[10px] uppercase tracking-wider text-[var(--ink-muted)]">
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
                <td className="py-2 pr-3">
                  <button
                    type="button"
                    onClick={() => onTeamClick(row.teamName)}
                    className="rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                    title="Lihat lineup tim"
                  >
                    <TeamBadge team={identityByName.get(row.teamName) ?? row.teamName} size="sm" />
                  </button>
                </td>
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
      {[...grouped.keys()]
        .sort((a, b) => a - b)
        .map((round) => (
          <div key={round} className="soft-card">
            <h3 className="text-sm font-semibold text-[var(--ink)]">Round {round}</h3>
            <ul className="mt-3 divide-y divide-[var(--line)] text-sm">
              {(grouped.get(round) ?? []).map((m) => (
                <li key={m._id} className="py-3 first:pt-0 last:pb-0">
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_minmax(0,1fr)] items-center gap-2">
                    {m.teamAName ? (
                      <button
                        type="button"
                        onClick={() => onTeamClick(m.teamAName!)}
                        className="min-w-0 rounded-md p-0.5 transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                      >
                        <TeamBadge team={m.teamAIdentity ?? m.teamAName!} size="sm" />
                      </button>
                    ) : (
                      <span className="text-[var(--ink-muted)]">—</span>
                    )}
                    <span className="text-xs text-[var(--ink-muted)]">
                      {m.status === "Finished"
                        ? `${m.teamAScore ?? 0} – ${m.teamBScore ?? 0}`
                        : "vs"}
                    </span>
                    {m.teamBName ? (
                      <button
                        type="button"
                        onClick={() => onTeamClick(m.teamBName!)}
                        className="min-w-0 rounded-md p-0.5 text-right transition-colors hover:bg-[var(--surface-frame)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--ink)]/40"
                      >
                        <TeamBadge team={m.teamBIdentity ?? m.teamBName!} size="sm" />
                      </button>
                    ) : (
                      <span className="text-right text-[var(--ink-muted)]">—</span>
                    )}
                  </div>
                </li>
              ))}
            </ul>
          </div>
        ))}
    </div>
  );
}
