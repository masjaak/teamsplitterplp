import { getBrandedTeam } from "@/lib/branded-teams";
import { SplitControls } from "./SplitControls";
import { SplitTeamCard } from "./SplitTeamCard";
import { TeamSlotManagerPanel } from "./TeamSlotManagerPanel";
import type { SplitResultSectionProps } from "./types";

function EmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="soft-card p-5 text-center text-sm text-muted-foreground">{children}</div>;
}

export function SplitResultSection({
  result,
  brandedSelection,
  players,
  onAddManualPlayer,
  onSplit,
  onReshuffle,
  onReset,
  onCopyWhatsApp,
  onExportCsv,
  onAssignSlot,
  onReservePlayer,
}: SplitResultSectionProps) {
  return (
    <>
      <SplitControls
        players={players}
        result={result}
        onAddManualPlayer={onAddManualPlayer}
        onSplit={onSplit}
        onReshuffle={onReshuffle}
        onReset={onReset}
        onCopyWhatsApp={onCopyWhatsApp}
        onExportCsv={onExportCsv}
      />

      <TeamSlotManagerPanel
        result={result}
        brandedSelection={brandedSelection}
        players={players}
        onAssign={onAssignSlot}
        onReserve={onReservePlayer}
      />

      <section className="mb-8">
        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Hasil Split Team</h2>
        {!result ? (
          <EmptyCard>
            Belum ada team yang digenerate. Klik Split Team setelah data player siap.
          </EmptyCard>
        ) : (
          <>
            <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
              {result.teams.map((team) => (
                <SplitTeamCard
                  key={team.index}
                  team={team}
                  branded={brandedSelection[team.index - 1] ?? getBrandedTeam(team.index)}
                />
              ))}
            </div>
            <div className="mt-6">
              <h3 className="mb-2 text-base font-semibold text-[var(--ink)]">Waiting List</h3>
              {result.waitingList.length === 0 ? (
                <EmptyCard>Belum ada waiting list.</EmptyCard>
              ) : (
                <div className="soft-card p-4">
                  <ul className="space-y-1.5 text-sm">
                    {result.waitingList.map((p, i) => (
                      <li key={p.id} className="flex justify-between gap-2">
                        <span>
                          {i + 1}. {p.name}{" "}
                          <span className="text-muted-foreground">/ {p.nickname}</span>
                        </span>
                        <span className="text-xs text-muted-foreground">
                          {p.main_role} · {p.status} · {p.rank}
                        </span>
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </div>
          </>
        )}
      </section>
    </>
  );
}
