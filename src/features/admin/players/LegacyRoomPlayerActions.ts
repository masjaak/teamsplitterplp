import { toast } from "sonner";
import {
  updatePlayer,
  deletePlayer,
  promotePlayerToTeam,
  substitutePlayer,
  assignRoomPlayerToTeamSlot,
  moveRoomPlayerToReserve,
  type Player,
  type CoreRole,
  type Status,
} from "@/lib/players";
import { derivePromotionRole } from "@/lib/player-status";
import { logAdminAction } from "@/lib/audit-log";
import { extractErrorMessage } from "@/lib/errors";
import type { Room } from "@/lib/rooms";

export function useLegacyRoomPlayerActions({
  selectedRoom,
  adminLabel,
  reload,
  missingRolesByTeam,
  clearSplitResult,
}: {
  selectedRoom: Room | null;
  adminLabel: string;
  reload: (showSpinner?: boolean) => Promise<void>;
  missingRolesByTeam: Record<string, string>;
  clearSplitResult: () => void;
}) {
  async function toggleValid(p: Player) {
    try {
      const wasValid = p.is_valid;
      await updatePlayer(p.id, { is_valid: !wasValid });
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: wasValid ? "player.invalidate" : "player.restore_valid",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: p.nickname,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update."));
    }
  }

  async function removePlayer(p: Player) {
    if (!confirm(`Hapus ${p.name} (${p.nickname})?`)) return;
    try {
      await deletePlayer(p.id);
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: "player.delete",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: `${p.nickname} (${p.name})`,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus."));
    }
  }

  async function changeStatus(p: Player, nextStatus: string) {
    if (p.status === nextStatus) return;
    try {
      await updatePlayer(p.id, { status: nextStatus as Status });
      if (selectedRoom) {
        void logAdminAction({
          roomId: selectedRoom.id,
          action: "player.status",
          actorLabel: adminLabel,
          targetType: "player",
          targetId: p.id,
          targetLabel: `${p.nickname}: ${p.status} → ${nextStatus}`,
          before: p.status,
          after: nextStatus,
        });
      }
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ubah status."));
    }
  }

  async function promoteCadangan(p: Player, teamName: string) {
    if (!selectedRoom) return;
    const role = derivePromotionRole(missingRolesByTeam[teamName] ?? "", p);
    try {
      await promotePlayerToTeam({
        roomCode: selectedRoom.roomCode,
        playerId: p.id,
        teamName,
        assignedRole: role,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "player.promote",
        actorLabel: adminLabel,
        targetType: "player",
        targetId: p.id,
        targetLabel: `${p.nickname} → ${teamName}${role ? ` (${role})` : ""}`,
      });
      toast.success(`Promote ${p.nickname} ke ${teamName}.`);
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal promote cadangan."));
    }
  }

  async function assignPlayerToSlot(
    player: Player,
    teamName: string,
    role: CoreRole,
    knownTeamNames: string[],
  ) {
    if (!selectedRoom) return;
    try {
      await assignRoomPlayerToTeamSlot({
        roomId: selectedRoom.id,
        playerId: player.id,
        teamName,
        assignedRole: role,
        knownTeamNames,
      });
      toast.success(`${player.nickname} masuk ${teamName} (${role}).`);
      clearSplitResult();
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal assign player ke slot."));
      throw e;
    }
  }

  async function movePlayerBackToReserve(player: Player) {
    if (!selectedRoom) return;
    try {
      await moveRoomPlayerToReserve({
        roomId: selectedRoom.id,
        playerId: player.id,
      });
      toast.success(`${player.nickname} dipindah ke Cadangan.`);
      clearSplitResult();
      reload();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal pindah player ke Cadangan."));
      throw e;
    }
  }

  // Live Ganti Pemain — admin replaces an active team player with a
  // reserve in one mutation. Server-side validation in
  // `convex/substitute_guard.ts`. Bracket structure / match rows are
  // never touched.
  async function confirmSubstitute(
    outgoing: Player,
    incoming: Player,
    outgoingStatus: "Batal" | "No-show",
  ): Promise<boolean> {
    if (!selectedRoom) return false;
    try {
      await substitutePlayer({
        outgoingPlayerId: outgoing.id,
        incomingPlayerId: incoming.id,
        outgoingStatus,
      });
      void logAdminAction({
        roomId: selectedRoom.id,
        action: "player.substitute",
        actorLabel: adminLabel,
        targetType: "player",
        targetId: incoming.id,
        targetLabel: `${outgoing.nickname} → ${incoming.nickname} (team ${outgoing.team_name || "—"}, ${outgoingStatus})`,
        before: outgoing.nickname,
        after: incoming.nickname,
      });
      toast.success(
        `Ganti ${outgoing.nickname} → ${incoming.nickname} di team ${outgoing.team_name}.`,
      );
      reload();
      return true;
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal ganti pemain."));
      return false;
    }
  }

  return {
    toggleValid,
    removePlayer,
    changeStatus,
    promoteCadangan,
    assignPlayerToSlot,
    movePlayerBackToReserve,
    confirmSubstitute,
  };
}
