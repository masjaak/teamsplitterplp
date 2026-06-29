import { useMemo, useState } from "react";
import { toast } from "sonner";
import { TeamBadge } from "@/components/ui/team-badge";
import { planAutoAssignRoomPlayersToTeamSlots } from "@/lib/auto-assign-team-slots";
import { getBrandedTeam } from "@/lib/branded-teams";
import type { BrandedTeam } from "@/lib/branded-teams";
import { isExcludedFromActive } from "@/lib/player-status";
import { CORE_ROLES } from "@/lib/players";
import type { CoreRole, Player } from "@/lib/players";
import type { SplitResult } from "@/lib/team-splitter";
import type { SplitSlotAssignHandler } from "./types";

function EmptyCard({ children }: { children: React.ReactNode }) {
  return <div className="soft-card p-5 text-center text-sm text-muted-foreground">{children}</div>;
}

export function TeamSlotManagerPanel({
  result,
  brandedSelection,
  players,
  onAssign,
  onReserve,
}: {
  result: SplitResult | null;
  brandedSelection: BrandedTeam[];
  players: Player[];
  onAssign: SplitSlotAssignHandler;
  onReserve: (player: Player) => Promise<void>;
}) {
  const [draftBySlot, setDraftBySlot] = useState<Record<string, string>>({});
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [autoBusy, setAutoBusy] = useState(false);
  const availablePlayers = useMemo(
    () =>
      players
        .filter((p) => p.is_valid && !isExcludedFromActive(p.status) && !p.team_name)
        .sort((a, b) => a.nickname.localeCompare(b.nickname)),
    [players],
  );
  const teamNames = useMemo(
    () =>
      result?.teams.map((team) => {
        const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
        return branded.name;
      }) ?? [],
    [brandedSelection, result],
  );

  async function autoAssignSlots() {
    const plan = planAutoAssignRoomPlayersToTeamSlots({
      result,
      teamNames,
      players,
    });
    if (plan.assignments.length === 0) {
      toast.error(plan.message);
      return;
    }

    setAutoBusy(true);
    try {
      for (const assignment of plan.assignments) {
        const player = players.find((p) => p.id === assignment.playerId);
        if (!player) continue;
        await onAssign(player, assignment.teamName, assignment.assignedRole, teamNames);
      }
      toast.success(plan.message);
    } catch {
      // onAssign already surfaces the Convex error; stop the batch.
    } finally {
      setAutoBusy(false);
    }
  }

  if (!result) {
    return (
      <section className="mb-6">
        <h2 className="mb-3 text-lg font-semibold text-[var(--ink)]">Kelola Slot Team</h2>
        <EmptyCard>
          Belum ada team/slot untuk room ini. Generate/split team dulu sebelum assign slot.
        </EmptyCard>
      </section>
    );
  }

  async function submitSlot(slotKey: string, teamName: string, role: CoreRole) {
    const playerId = draftBySlot[slotKey] ?? "";
    const player = availablePlayers.find((p) => p.id === playerId);
    if (!player) {
      toast.error("Pilih player dulu.");
      return;
    }
    setBusyKey(slotKey);
    try {
      await onAssign(player, teamName, role, teamNames);
      setDraftBySlot((current) => ({ ...current, [slotKey]: "" }));
    } finally {
      setBusyKey(null);
    }
  }

  async function moveToReserve(slotKey: string, player: Player) {
    setBusyKey(slotKey);
    try {
      await onReserve(player);
    } finally {
      setBusyKey(null);
    }
  }

  return (
    <section className="mb-8">
      <div className="mb-3 flex flex-wrap items-end justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-[var(--ink)]">Kelola Slot Team</h2>
          <p className="mt-1 text-sm text-muted-foreground">
            Assign player ke slot kosong atau pindahkan kembali ke Cadangan.
          </p>
        </div>
        <span className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-3 py-1 text-xs font-medium text-muted-foreground">
          {availablePlayers.length} cadangan tersedia
        </span>
        <button
          type="button"
          onClick={() => void autoAssignSlots()}
          disabled={autoBusy || availablePlayers.length === 0}
          className="soft-button-primary inline-flex items-center justify-center text-xs disabled:cursor-not-allowed disabled:opacity-50"
        >
          {autoBusy ? "Auto assign..." : "Auto Assign Slot"}
        </button>
      </div>

      <div className="grid gap-3 lg:grid-cols-2">
        {result.teams.map((team) => {
          const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
          const teamName = teamNames[team.index - 1] ?? branded.name;
          return (
            <div key={team.index} className="soft-card overflow-hidden">
              <div className="border-b border-[var(--line)] p-4">
                <TeamBadge team={branded} size="md" />
              </div>
              <div className="divide-y divide-[var(--line)]">
                {team.slots.map((slot) => {
                  const role = (CORE_ROLES as readonly string[]).includes(slot.role)
                    ? (slot.role as CoreRole)
                    : null;
                  const slotKey = `${teamName}:${slot.role}`;
                  const busy = busyKey === slotKey;
                  return (
                    <div
                      key={slotKey}
                      className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                          {slot.role}
                        </div>
                        {slot.player ? (
                          <div className="mt-1 min-w-0">
                            <div className="truncate text-sm font-semibold text-[var(--ink)]">
                              {slot.player.nickname}
                            </div>
                            <div className="truncate text-xs text-muted-foreground">
                              {slot.player.name} · {slot.player.rank}
                            </div>
                          </div>
                        ) : (
                          <div className="mt-1 text-sm text-muted-foreground">Slot kosong</div>
                        )}
                      </div>

                      {slot.player ? (
                        <button
                          type="button"
                          onClick={() => void moveToReserve(slotKey, slot.player as Player)}
                          disabled={busy}
                          className="soft-button-secondary shrink-0 text-xs"
                        >
                          {busy ? "Memindahkan..." : "Jadikan Cadangan"}
                        </button>
                      ) : role ? (
                        <div className="flex w-full gap-2 sm:w-auto">
                          <select
                            value={draftBySlot[slotKey] ?? ""}
                            onChange={(e) =>
                              setDraftBySlot((current) => ({
                                ...current,
                                [slotKey]: e.target.value,
                              }))
                            }
                            disabled={busy || availablePlayers.length === 0}
                            className="min-w-0 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2 text-sm outline-none focus:border-[var(--primary)] focus:ring-2 focus:ring-[var(--primary)]/15 disabled:cursor-not-allowed disabled:opacity-60 sm:w-56"
                          >
                            <option value="">
                              {availablePlayers.length ? "Pilih cadangan" : "Tidak ada cadangan"}
                            </option>
                            {availablePlayers.map((p) => (
                              <option key={p.id} value={p.id}>
                                {p.nickname} · {p.main_role} · {p.status}
                              </option>
                            ))}
                          </select>
                          <button
                            type="button"
                            onClick={() => void submitSlot(slotKey, teamName, role)}
                            disabled={busy || !draftBySlot[slotKey]}
                            className="btn-secondary shrink-0 text-xs disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            {busy ? "Assign..." : "Assign"}
                          </button>
                        </div>
                      ) : (
                        <span className="text-xs text-destructive">Role tidak valid</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          );
        })}
      </div>

      <div className="mt-4 soft-card p-4">
        <div className="mb-2 text-sm font-semibold text-[var(--ink)]">
          Cadangan / Belum Masuk Slot
        </div>
        {availablePlayers.length === 0 ? (
          <p className="text-sm text-muted-foreground">
            Tidak ada player valid yang belum masuk team.
          </p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {availablePlayers.map((p) => (
              <span
                key={p.id}
                className="rounded-full border border-[var(--line)] bg-[var(--surface)] px-2.5 py-1 text-xs text-muted-foreground"
              >
                <span className="font-medium text-[var(--ink)]">{p.nickname}</span> · {p.main_role}{" "}
                · {p.status}
              </span>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
