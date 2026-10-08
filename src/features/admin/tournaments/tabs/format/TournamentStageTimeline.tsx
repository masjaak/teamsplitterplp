import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import type { TournamentData } from "../../model/types";
import { formatTournamentLabel as label } from "../../model/labels";

export function TournamentStageTimeline({
  data,
  busy,
  onGenerate,
  onPublish,
  onStart,
}: {
  data: TournamentData;
  busy: boolean;
  onGenerate: (stageId: string) => void;
  onPublish: (stageId: string) => void;
  onStart: (stageId: string) => void;
}) {
  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <h2 className="font-semibold">Stage Timeline</h2>
      <div className="mt-4 grid gap-3 lg:grid-cols-2">
        {data.stages.map((stage) => {
          const stageAvailableNow =
            stage.order === 1 ||
            data.stages.some(
              (previousStage) =>
                previousStage.order === stage.order - 1 && previousStage.status === "completed",
            );
          const stageReadyForGenerate =
            stageAvailableNow &&
            (data.tournament.participantMode !== "team" ||
              data.teamReadiness?.canGenerateBracket === true);
          const stageBlocker = !stageAvailableNow
            ? `Menunggu Stage ${stage.order - 1} selesai.`
            : data.teamReadiness?.blockers[0];
          return (
            <article
              key={stage._id}
              className="flex h-full flex-col rounded-xl border border-[var(--line)] p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <p className="text-xs text-[var(--ink-muted)]">Stage {stage.order}</p>
                  <h3 className="mt-1 font-semibold">{stage.name}</h3>
                </div>
                <Badge variant="outline">{label(stage.status)}</Badge>
              </div>
              <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
                <div>
                  <dt className="text-[var(--ink-muted)]">Source</dt>
                  <dd className="mt-1">
                    {stage.order === 1 ? "Tournament participants" : "Previous stage qualifiers"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Best-of</dt>
                  <dd className="mt-1">{stage.config.bestOf}</dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Group</dt>
                  <dd className="mt-1">{stage.config.groupCount}</dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Advancement</dt>
                  <dd className="mt-1">
                    {stage.config.advancement
                      ? `${stage.config.advancement.mode} top ${stage.config.advancement.topN}`
                      : "Final stage"}
                  </dd>
                </div>
                <div>
                  <dt className="text-[var(--ink-muted)]">Seeding</dt>
                  <dd className="mt-1">
                    {stage.config.seedingMethod ? label(stage.config.seedingMethod) : "—"}
                  </dd>
                </div>
              </dl>
              {stage.type === "double_elimination" && (
                <p className="mt-3 text-xs text-[var(--ink-muted)]">
                  Grand Final memakai one-series final; bracket reset tidak diaktifkan pada Phase 1.
                </p>
              )}
              {["configured", "draft"].includes(stage.status) && (
                <div className="mt-auto border-t border-[var(--line)] pt-4">
                  {stageBlocker && !stageReadyForGenerate && (
                    <p className="mb-3 text-xs text-[var(--ink-muted)]">{stageBlocker}</p>
                  )}
                  <Button
                    variant={stageReadyForGenerate ? "default" : "secondary"}
                    className="w-full sm:w-auto"
                    onClick={() => onGenerate(stage._id)}
                    disabled={busy || !stageReadyForGenerate}
                  >
                    {stage.order === 1 ? "Generate Stage 1" : "Generate Stage 2"}
                  </Button>
                </div>
              )}
              {stage.status === "ready" && (
                <div className="mt-auto flex flex-col gap-2 border-t border-[var(--line)] pt-4 sm:grid sm:grid-cols-2">
                  <Button variant="outline" onClick={() => onPublish(stage._id)} disabled={busy}>
                    Publish Bracket
                  </Button>
                  <Button
                    disabled={data.tournament.status !== "ongoing"}
                    onClick={() => onStart(stage._id)}
                  >
                    Mulai Stage
                  </Button>
                </div>
              )}
            </article>
          );
        })}
      </div>
    </section>
  );
}
