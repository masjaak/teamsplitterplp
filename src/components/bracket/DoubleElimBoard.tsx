import { useMemo } from "react";
import type { BracketMatchRow } from "@/lib/brackets";
import type { Player } from "@/lib/players";
import { BracketBoardView, type BracketBoardViewMode } from "@/components/bracket/BracketBoardView";

// Esports-style double-elimination board: Winner Bracket on top, Lower
// Bracket below, Grand Final at the end. Each section reuses the polished
// BracketBoardView (team logos, scores, status badges, MVP, connector
// lines) so the DE board matches the single-elim board exactly — just
// split into the three DE sections.

interface DoubleElimBoardProps {
  matches: BracketMatchRow[];
  players: Player[];
  mode?: BracketBoardViewMode;
  onEditMatch?: (matchId: string) => void;
  onSetMatchTime?: (matchId: string, time: string) => void;
  scheduleTz?: string;
  onTeamClick?: (teamName: string) => void;
  onParticipantClick?: (participantId: string) => void;
  canEditMatch?: (matchId: string) => boolean;
  entryType?: "individual" | "team";
}

const SECTIONS: { key: string; label: string }[] = [
  { key: "winner", label: "Upper Bracket" },
  { key: "loser", label: "Lower Bracket" },
  { key: "grand_final", label: "Grand Final" },
];

export function DoubleElimBoard({
  matches,
  players,
  mode = "public",
  onEditMatch,
  onSetMatchTime,
  scheduleTz,
  onTeamClick,
  onParticipantClick,
  canEditMatch,
  entryType = "team",
}: DoubleElimBoardProps) {
  const sections = useMemo(
    () =>
      SECTIONS.map((s) => ({
        ...s,
        matches: matches.filter((m) => (m.bracketSection ?? "winner") === s.key),
      })).filter((s) => s.matches.length > 0),
    [matches],
  );

  return (
    <div className="space-y-4">
      {sections.map((s) => (
        <section key={s.key}>
          <h3 className="mb-2 text-sm font-semibold tracking-wide text-[var(--ink)]">{s.label}</h3>
          <BracketBoardView
            matches={s.matches}
            players={players}
            mode={mode}
            onEditMatch={onEditMatch}
            onSetMatchTime={onSetMatchTime}
            scheduleTz={scheduleTz}
            onTeamClick={onTeamClick}
            onParticipantClick={onParticipantClick}
            canEditMatch={canEditMatch}
            entryType={entryType}
            allGraphMatches={matches}
            suppressLegacyNotice
            compact={s.key === "loser"}
            labelForRound={
              s.key === "grand_final"
                ? (round) => (round === 2 ? "Grand Final Reset" : "Grand Final 1")
                : (round) => `Round ${round}`
            }
          />
        </section>
      ))}
    </div>
  );
}
