import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { TeamLogo } from "@/components/ui/team-badge";
import type { TeamIdentity } from "@/lib/branded-teams";

export type TournamentRosterMember = {
  playerId: string;
  displayName: string;
  nickname: string;
  primaryRole: string;
  secondaryRole: string;
  rank: string;
  rankStars: number;
  assignedRole: string;
  fallbackUsed: boolean;
};

export type TournamentRosterTeam = {
  participantId: string;
  name: string;
  teamIdentity?: TeamIdentity;
  roster?: TournamentRosterMember[];
};

export function TournamentTeamRosterDialog({
  team,
  open,
  onOpenChange,
}: {
  team: TournamentRosterTeam | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const roster = team?.roster ?? [];
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="bottom-0 left-0 top-auto max-h-[85dvh] w-full max-w-none translate-x-0 translate-y-0 overflow-y-auto rounded-t-2xl border-[var(--line)] bg-[var(--surface)] p-4 text-[var(--ink)] sm:bottom-auto sm:left-[50%] sm:top-[50%] sm:max-w-lg sm:translate-x-[-50%] sm:translate-y-[-50%] sm:rounded-2xl sm:p-6">
        {team && (
          <>
            <DialogHeader className="pr-8 text-left">
              <div className="flex items-center gap-3">
                {team.teamIdentity && <TeamLogo team={team.teamIdentity} size="lg" />}
                <div className="min-w-0">
                  <DialogTitle className="truncate text-[var(--ink)]">{team.name}</DialogTitle>
                  <DialogDescription className="mt-1 text-[var(--ink-muted)]">
                    Roster tournament · {roster.length} pemain
                  </DialogDescription>
                </div>
              </div>
            </DialogHeader>
            {roster.length === 0 ? (
              <p className="rounded-xl border border-dashed border-[var(--line)] p-4 text-sm text-[var(--ink-muted)]">
                Snapshot roster belum tersedia untuk team ini.
              </p>
            ) : (
              <ol className="space-y-2">
                {roster.map((member) => (
                  <li
                    key={member.playerId}
                    className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2.5"
                  >
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold">
                        {member.nickname || member.displayName}
                      </p>
                      <p className="truncate text-xs text-[var(--ink-muted)]">
                        {member.rank || "Rank belum tersedia"}
                        {member.rankStars > 0 ? ` · ${member.rankStars} stars` : ""}
                      </p>
                      <p className="truncate text-[11px] text-[var(--ink-muted)]">
                        Utama {member.primaryRole || "—"} · Cadangan {member.secondaryRole || "—"}
                      </p>
                    </div>
                    <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs font-semibold">
                      {member.assignedRole || "Flex"}
                      {member.fallbackUsed ? " · alternatif" : ""}
                    </span>
                  </li>
                ))}
              </ol>
            )}
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
