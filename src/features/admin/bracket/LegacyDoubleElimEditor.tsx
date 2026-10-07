import { type BracketMatchRow } from "@/lib/brackets";
import type { Player } from "@/lib/players";
import { BracketMatchCard } from "./LegacyBracketMatchCard";

export function DoubleElimEditor({
  matches,
  players,
  onChanged,
  onResultChanged,
  roomId,
  actorLabel,
}: {
  matches: BracketMatchRow[];
  players: Player[];
  onChanged: () => void;
  onResultChanged?: () => void;
  roomId: string;
  actorLabel: string;
}) {
  const sections: { key: string; label: string }[] = [
    { key: "winner", label: "Winner Bracket" },
    { key: "loser", label: "Lower Bracket" },
    { key: "grand_final", label: "Grand Final" },
  ];
  return (
    <>
      {sections.map((s) => {
        const inSection = matches
          .filter((m) => (m.bracketSection ?? "winner") === s.key)
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber);
        if (inSection.length === 0) return null;
        return (
          <div key={s.key} className="soft-card p-4">
            <h3 className="mb-3 text-base font-semibold">{s.label}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {inSection.map((m) => (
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
        );
      })}
    </>
  );
}
