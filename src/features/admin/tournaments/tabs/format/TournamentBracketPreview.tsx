import { Button } from "@/components/ui/button";
import type { Stage, TournamentData } from "../../model/types";
import { formatTournamentLabel as label } from "../../model/labels";
import { participantName } from "./model";

export function TournamentBracketPreview({
  data,
  stage,
  preview,
  busy,
  onApply,
}: {
  data: TournamentData;
  stage?: Stage;
  preview: any;
  busy: boolean;
  onApply: () => void;
}) {
  if (!preview) return null;

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="border-b border-[var(--line)] pb-4">
        <div>
          <h2 className="font-semibold">Bracket / Pairing Preview</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {preview.matches.length} match · {preview.participantCount} participant ·{" "}
            {preview.byeCount} BYE. Preview belum menulis production.
          </p>
          {stage?.type === "round_robin" && preview.matches.length > 100 && (
            <p className="mt-2 text-sm text-amber-700">
              {preview.participantCount} team akan menghasilkan {preview.matches.length} match pada{" "}
              {stage.config.groupCount > 1 ? "Round Robin per group" : "Single Round Robin"}.
            </p>
          )}
        </div>
        <div
          data-ui-role="preview-actions"
          className="mt-4 flex flex-col gap-2 border-t border-[var(--line)] pt-4 sm:flex-row sm:justify-end"
        >
          <Button className="w-full sm:w-auto" onClick={onApply} disabled={busy}>
            Terapkan
          </Button>
        </div>
      </div>
      <div className="mt-4 overflow-x-auto">
        {stage?.type === "round_robin" ? (
          <div className="min-w-[680px] space-y-3">
            {(preview.groups?.length
              ? preview.groups
              : [{ name: undefined, participantIds: [] }]
            ).map((group: any) => {
              const groupMatches = group.name
                ? preview.matches.filter((match: any) => match.group === group.name)
                : preview.matches;
              const groupRounds = [
                ...new Set<number>(groupMatches.map((match: any) => Number(match.round))),
              ];
              return (
                <section
                  key={group.name ?? "overall"}
                  className="rounded-xl bg-[var(--surface-frame)] p-3"
                >
                  {group.name && (
                    <>
                      <h3 className="text-sm font-semibold">Group {group.name}</h3>
                      <p className="mt-1 text-xs text-[var(--ink-muted)]">
                        {group.participantIds.length} team · {groupRounds.length} round
                      </p>
                      <div className="mt-2 flex flex-wrap gap-2 text-xs">
                        {group.participantIds.map((participantId: string) => (
                          <span
                            key={participantId}
                            className="rounded-lg border border-[var(--line)] px-2 py-1"
                          >
                            {participantName(data, participantId)}
                          </span>
                        ))}
                      </div>
                    </>
                  )}
                  <div className="mt-3 space-y-2">
                    {groupRounds.map((round) => (
                      <div key={round} className="rounded-lg border border-[var(--line)] p-2">
                        <h4 className="text-xs font-semibold">Round {round}</h4>
                        <div className="mt-2 grid gap-2 lg:grid-cols-2">
                          {groupMatches
                            .filter((match: any) => match.round === round)
                            .map((match: any) => (
                              <div
                                key={match.key}
                                className="rounded-lg border border-[var(--line)] p-2 text-xs"
                              >
                                <p className="text-[var(--ink-muted)]">Match {match.matchNumber}</p>
                                <p className="mt-1">
                                  {participantName(data, match.participantAId)} vs{" "}
                                  {participantName(data, match.participantBId)}
                                </p>
                              </div>
                            ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="grid min-w-[680px] grid-cols-2 gap-2 lg:grid-cols-3">
            {preview.matches.map((match: any) => (
              <div key={match.key} className="rounded-xl border border-[var(--line)] p-3 text-xs">
                <p className="text-[var(--ink-muted)]">
                  {match.group ? `Group ${match.group} · ` : ""}
                  {match.section ? `${label(match.section)} · ` : ""}R{match.round} M
                  {match.matchNumber}
                </p>
                <p className="mt-2">
                  {participantName(data, match.participantAId)} vs{" "}
                  {participantName(data, match.participantBId)}
                </p>
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
