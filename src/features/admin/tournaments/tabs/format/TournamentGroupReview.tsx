import { Badge } from "@/components/ui/badge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import type { Participant, Stage } from "../../model/types";
import { participantName, type TournamentGroupPreview } from "./model";

export function TournamentGroupReview({
  participants,
  stage,
  groups,
  assignmentLabel,
  locked,
  busy,
  onMove,
}: {
  participants: Participant[];
  stage: Stage;
  groups: TournamentGroupPreview[];
  assignmentLabel: string;
  locked: boolean;
  busy: boolean;
  onMove: (participantId: string, group: string) => void;
}) {
  if (stage.config.groupCount <= 1 && !stage.config.balanced) return null;

  const data = { participants };

  return (
    <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5">
      <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="font-semibold">Group Review</h2>
          <p className="mt-1 text-sm text-[var(--ink-muted)]">
            {assignmentLabel}. Admin dapat memindahkan team sebelum Stage 1 memiliki hasil.
          </p>
        </div>
        {locked && <Badge variant="outline">Terkunci setelah hasil</Badge>}
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {groups.map((group) => (
          <article key={group.name} className="rounded-xl border border-[var(--line)] p-3">
            <div className="flex items-center justify-between">
              <h3 className="font-semibold">Group {group.name}</h3>
              <span className="text-xs text-[var(--ink-muted)]">
                {group.participantIds.length} team
              </span>
            </div>
            <ul className="mt-3 space-y-2">
              {group.participantIds.map((participantId) => (
                <li
                  key={participantId}
                  className="flex items-center justify-between gap-2 rounded-lg bg-[var(--surface-frame)] px-2 py-2 text-sm"
                >
                  <span className="min-w-0 truncate">{participantName(data, participantId)}</span>
                  <SoftSelect
                    value={group.name}
                    onValueChange={(groupName) => onMove(participantId, groupName)}
                    disabled={busy || locked}
                    ariaLabel={`Group ${participantName(data, participantId)}`}
                    size="sm"
                    className="shrink-0"
                  >
                    {groups.map((option) => (
                      <SoftSelectItem key={option.name} value={option.name}>
                        Group {option.name}
                      </SoftSelectItem>
                    ))}
                  </SoftSelect>
                </li>
              ))}
            </ul>
          </article>
        ))}
      </div>
    </section>
  );
}
