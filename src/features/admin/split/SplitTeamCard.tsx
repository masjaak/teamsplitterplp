import { useState } from "react";
import { ChevronDown } from "lucide-react";
import { TeamBadge } from "@/components/ui/team-badge";
import type { BrandedTeam } from "@/lib/branded-teams";
import type { Team } from "@/lib/team-splitter";

export function SplitTeamCard({ team, branded }: { team: Team; branded: BrandedTeam }) {
  const [open, setOpen] = useState(false);
  const filled = team.slots.filter((s) => s.player).length;

  return (
    <div className="soft-card overflow-hidden self-start">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between gap-2 p-4 text-left transition-colors hover:bg-[var(--surface-frame)]"
        aria-expanded={open}
      >
        <TeamBadge team={branded} size="md" />
        <span className="flex shrink-0 items-center gap-2 text-xs text-muted-foreground">
          {open ? team.note : `${filled} pemain`}
          <ChevronDown
            className={`h-4 w-4 transition-transform ${open ? "rotate-180" : ""}`}
            aria-hidden
          />
        </span>
      </button>
      {open && (
        <ul className="space-y-1.5 border-t border-[var(--line)] px-4 pb-4 pt-3 text-sm">
          {team.slots.map((slot, i) => (
            <li key={i} className="flex justify-between gap-2">
              <span className="font-medium text-muted-foreground">{slot.role}</span>
              <span className="truncate text-right">
                {slot.player ? (
                  <>
                    {slot.player.name}{" "}
                    <span className="text-muted-foreground">/ {slot.player.nickname}</span>{" "}
                    <span className="text-xs text-muted-foreground">· {slot.player.rank}</span>
                  </>
                ) : (
                  <span className="text-muted-foreground">-</span>
                )}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
