import { useMemo, useState } from "react";
import { toast } from "sonner";
import { assignTeamsToPlayers, clearTeamAssignmentsForRoom, type Player } from "@/lib/players";
import { extractErrorMessage } from "@/lib/errors";
import { logAdminAction } from "@/lib/audit-log";
import { resetBracket } from "@/lib/brackets";
import {
  splitTeams,
  splitTeamsIncremental,
  formatWhatsApp,
  exportCsv,
  type SplitResult,
} from "@/lib/team-splitter";
import {
  type BrandedTeam,
  assessTeamCatalog,
  findBrandedTeamByName,
  getBrandedTeam,
  pickRandomBrandedTeams,
} from "@/lib/branded-teams";
import { resetTeamsForRoom } from "@/lib/reset-teams";
import { regenerateTeamAssignments } from "@/lib/regenerate-assignments";
import { isExcludedFromActive } from "@/lib/player-status";
import type { Room } from "@/lib/rooms";

export function useLegacySplitWorkflow({
  selectedRoom,
  players,
  adminLabel,
  activeTeamCatalog,
  reload,
}: {
  selectedRoom: Room | null;
  players: Player[];
  adminLabel: string;
  activeTeamCatalog: readonly BrandedTeam[];
  reload: (showSpinner?: boolean) => Promise<void>;
}) {
  const [result, setResult] = useState<SplitResult | null>(null);
  // Holds the randomly-selected branded identities for the current
  // result.teams[0..N-1]. Re-rolled on every Split / Reshuffle so the
  // same teams aren't always picked. Cleared on Reset.
  const [brandedSelection, setBrandedSelection] = useState<BrandedTeam[]>([]);

  // Phase 7.2 — keep self-registered squads intact during Split (default off).
  async function handleSplit(reshuffle = false) {
    const eligible = players.filter((p) => p.is_valid);
    if (eligible.filter((p) => p.status !== "Cadangan").length < 5) {
      toast.error("Minimal butuh 5 player valid untuk split team.");
      return;
    }
    // Registered squads are ALWAYS kept intact when present — no manual
    // toggle. Solo-only rooms fall through to the normal balancer.
    const hasRegisteredTeams = eligible.some((p) => (p.registered_team_name ?? "").trim() !== "");
    // Split Team = incremental (existing teams frozen, only new players placed).
    // Acak Ulang (reshuffle) = full re-split (registered squads still kept intact).
    const split = reshuffle
      ? splitTeams(eligible, true, { preserveRegisteredTeams: hasRegisteredTeams })
      : splitTeamsIncremental(eligible, false);
    // Identity per team:
    //  - a preserved registered squad KEEPS its claimed branded identity
    //    (registered_team_name = a branded name they picked at signup);
    //  - solo-balanced teams get fresh random identities that don't
    //    collide with the claimed ones.
    const teamRegNames = split.teams.map((team) => {
      // Frozen team keeps its already-assigned identity…
      const assigned = team.slots.map((s) => (s.player?.team_name ?? "").trim()).filter(Boolean);
      if (assigned.length > 0 && assigned.every((n) => n === assigned[0])) return assigned[0];
      // …else a registered squad keeps the identity it claimed at signup.
      const names = team.slots
        .map((s) => (s.player?.registered_team_name ?? "").trim())
        .filter(Boolean);
      return names.length > 0 && names.every((n) => n === names[0]) ? names[0] : null;
    });
    const regNameSet = new Set(teamRegNames.filter((n): n is string => !!n));
    const generatedTeamCount = split.teams.length - teamRegNames.filter(Boolean).length;
    const catalogReadiness = assessTeamCatalog(
      generatedTeamCount,
      activeTeamCatalog.filter((team) => !regNameSet.has(team.name)),
    );
    if (!catalogReadiness.canAssignCatalog) {
      toast.error(catalogReadiness.blocker ?? "Catalog team belum cukup untuk split ini.");
      return;
    }
    const soloQueue = pickRandomBrandedTeams(
      activeTeamCatalog.length,
      Math.random,
      activeTeamCatalog,
    ).filter((b) => !regNameSet.has(b.name));
    let qi = 0;
    const branded: BrandedTeam[] = split.teams.map((_, i) =>
      teamRegNames[i]
        ? findBrandedTeamByName(teamRegNames[i] as string)
        : (soloQueue[qi++] ?? getBrandedTeam(i + 1)),
    );
    if (branded.some((team) => !team)) {
      toast.error("Catalog team belum cukup untuk split ini.");
      return;
    }
    setResult(split);
    setBrandedSelection(branded);

    // Persist branded team assignments for the public room view.
    // Non-fatal: admin's local result is still usable if Convex fails.
    if (!selectedRoom) return;
    const assignments: Array<{
      playerId: string;
      teamName: string;
      assignedRole: string;
    }> = [];
    for (const team of split.teams) {
      const brandForThisTeam = branded[team.index - 1];
      if (!brandForThisTeam) {
        toast.error("Catalog team belum cukup untuk split ini.");
        return;
      }
      for (const slot of team.slots) {
        if (slot.player) {
          assignments.push({
            playerId: slot.player.id,
            teamName: brandForThisTeam.name,
            // The role the splitter actually slotted them into. After
            // this persists, the public roster shows ONE role per
            // player instead of "Main / Secondary".
            assignedRole: slot.role,
          });
        }
      }
    }
    try {
      await regenerateTeamAssignments(selectedRoom.roomCode, assignments, {
        clearAssignments: clearTeamAssignmentsForRoom,
        assignAssignments: (rc, list) => assignTeamsToPlayers(rc, list),
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: reshuffle ? "team.regenerate" : "team.split",
        actorLabel: adminLabel,
        targetType: "room",
        targetId: selectedRoom.id,
        targetLabel: `${split.teams.length} team`,
      });
      reload(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan team ke Convex."));
    }
  }

  async function handleReset() {
    setResult(null);
    setBrandedSelection([]);
    if (!selectedRoom) return;
    try {
      // Reset Teams must clear BOTH player.teamName values AND the
      // existing bracket so the next Split + Generate Bracket starts
      // fresh with the new random team identities. Bug history: previous
      // version only cleared player.teamName, so the bracket kept the
      // old 4 names forever — making it look like Split always picked
      // the same teams.
      await resetTeamsForRoom(selectedRoom.roomCode, {
        clearAssignments: clearTeamAssignmentsForRoom,
        resetBracket,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "team.reset",
        actorLabel: adminLabel,
        targetType: "room",
        targetId: selectedRoom.id,
      });
      reload(false);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal reset team di Convex."));
    }
  }

  async function handleCopyWA() {
    if (!result || !selectedRoom) return;
    try {
      await navigator.clipboard.writeText(
        formatWhatsApp(result, {
          title: selectedRoom.title,
          mabarTime: `${selectedRoom.matchTime} WIB`,
          // Pass the actual shuffled selection so the WhatsApp text
          // matches what's shown in the UI / persisted on players.
          teamNames: brandedSelection.map((b) => b.name),
        }),
      );
      toast.success("Format WhatsApp berhasil dicopy.");
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  function handleExportCsv() {
    const csv = exportCsv(players);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pak-login-${selectedRoom?.roomCode ?? "all"}-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  // Teams with < 5 active players (where some Batal/No-show happened
  // after Split Team). Surface a "Promote ke <Team>" pill on each
  // Cadangan row in PlayerList.
  const { incompleteTeams, missingRolesByTeam } = useMemo(() => {
    if (!result || brandedSelection.length === 0) {
      return {
        incompleteTeams: [] as string[],
        missingRolesByTeam: {} as Record<string, string>,
      };
    }
    const incomplete: string[] = [];
    const missing: Record<string, string> = {};
    // Use the splitter's own team.slots structure as the source of
    // truth for which roles each team should have.
    for (const team of result.teams) {
      const branded = brandedSelection[team.index - 1] ?? getBrandedTeam(team.index);
      const teamPlayers = players.filter(
        (pl) => pl.team_name === branded.name && !isExcludedFromActive(pl.status),
      );
      if (teamPlayers.length < 5) {
        incomplete.push(branded.name);
        // Find which canonical role is missing — the first role from
        // team.slots.role that nobody on the active team is filling.
        const filledRoles = new Set(teamPlayers.map((pl) => pl.assigned_role).filter(Boolean));
        const slot = team.slots.find((s) => !filledRoles.has(s.role));
        missing[branded.name] = slot ? slot.role : "";
      }
    }
    return { incompleteTeams: incomplete, missingRolesByTeam: missing };
  }, [result, brandedSelection, players]);

  return {
    result,
    setResult,
    brandedSelection,
    setBrandedSelection,
    incompleteTeams,
    missingRolesByTeam,
    handleSplit,
    handleReset,
    handleCopyWA,
    handleExportCsv,
  };
}
