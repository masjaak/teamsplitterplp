import { useMemo } from "react";
import type { BracketMatchRow } from "@/lib/brackets";

// Esports-style double-elimination board: Winner Bracket on top, Lower
// Bracket below, Grand Final at the end. Each section lays its rounds out
// as horizontally-scrollable columns. Read-only (results are edited via the
// existing match cards / editor view). Memoized grouping keeps 16/32/64
// team boards from re-grouping on every render.

interface DoubleElimBoardProps {
  matches: BracketMatchRow[];
}

const SECTIONS: { key: string; label: string }[] = [
  { key: "winner", label: "Winner Bracket" },
  { key: "loser", label: "Lower Bracket" },
  { key: "grand_final", label: "Grand Final" },
];

function MiniMatch({ m }: { m: BracketMatchRow }) {
  const row = (team: string | undefined, score: number | undefined, win: boolean, bye: boolean) => (
    <div
      className={
        "flex items-center justify-between gap-2 px-2.5 py-1.5 text-xs " +
        (win ? "font-semibold text-[var(--ink)]" : "text-[var(--ink-secondary)]")
      }
    >
      <span className="truncate">
        {team ? (
          team
        ) : bye ? (
          <span className="text-[var(--ink-muted)]">BYE</span>
        ) : (
          <span className="text-[var(--ink-muted)]">TBD</span>
        )}
      </span>
      <span className="tabular-nums text-[var(--ink-muted)]">{score ?? "–"}</span>
    </div>
  );
  const winA = m.status === "Finished" && m.winnerTeamName === m.teamAName;
  const winB = m.status === "Finished" && m.winnerTeamName === m.teamBName;
  return (
    <div className="w-44 overflow-hidden rounded-[10px] border border-[var(--line)] bg-[var(--surface)]">
      <div className="border-b border-[var(--line)] px-2.5 py-0.5 text-[10px] text-[var(--ink-muted)]">
        Match {m.matchNumber}
      </div>
      {row(m.teamAName, m.teamAScore, winA, !!m.slotABye)}
      <div className="border-t border-[var(--line)]" />
      {row(m.teamBName, m.teamBScore, winB, !!m.slotBBye)}
    </div>
  );
}

export function DoubleElimBoard({ matches }: DoubleElimBoardProps) {
  const sections = useMemo(() => {
    return SECTIONS.map((s) => {
      const inSection = matches.filter((m) => (m.bracketSection ?? "winner") === s.key);
      const rounds = new Map<number, BracketMatchRow[]>();
      for (const m of inSection) {
        const arr = rounds.get(m.round) ?? [];
        arr.push(m);
        rounds.set(m.round, arr);
      }
      const cols = [...rounds.keys()]
        .sort((a, b) => a - b)
        .map((r) => ({
          round: r,
          matches: (rounds.get(r) ?? []).sort((a, b) => a.matchNumber - b.matchNumber),
        }));
      return { ...s, cols };
    }).filter((s) => s.cols.length > 0);
  }, [matches]);

  return (
    <div className="space-y-5">
      {sections.map((s) => (
        <div key={s.key} className="soft-card !p-4">
          <h3 className="mb-3 text-sm font-semibold text-[var(--ink)]">{s.label}</h3>
          <div className="overflow-x-auto pb-2">
            <div className="flex gap-6">
              {s.cols.map((col) => (
                <div key={col.round} className="flex shrink-0 flex-col gap-3">
                  <p className="text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    {s.key === "grand_final" ? "Final" : `Round ${col.round}`}
                  </p>
                  <div className="flex flex-col justify-around gap-3">
                    {col.matches.map((m) => (
                      <MiniMatch key={m._id} m={m} />
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      ))}
    </div>
  );
}
