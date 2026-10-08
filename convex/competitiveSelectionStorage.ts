import type { Id } from "./_generated/dataModel";
import { cleanText } from "./competitiveSelectionModel";
import { normalizeCompetitiveSelectionStatus } from "./competitiveSelectionPreview";
import type {
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionSavedDisplayRow,
} from "./competitiveSelectionModel";

export function getSavedSelectionInsertPayload(input: {
  roomId: Id<"rooms">;
  roomCode: string;
  row: CompetitiveSelectionPreviewRow;
  topNPerRole: number;
  generatedAt: number;
  generatedByAdmin: string;
}) {
  const persistedRoleUsed =
    input.row.selectionStatus === "Selected"
      ? input.row.roleUsed
      : (input.row.roleUsed ?? input.row.mainRole);

  return {
    roomId: input.roomId,
    roomCode: input.roomCode,
    playerId: input.row.playerId as Id<"players">,
    roleUsed: persistedRoleUsed ?? undefined,
    fallbackUsed: input.row.fallbackUsed,
    mainRoleSnapshot: input.row.mainRoleSnapshot ?? input.row.mainRole ?? undefined,
    secondaryRoleSnapshot: input.row.secondaryRoleSnapshot ?? input.row.secondaryRole ?? undefined,
    rankUsed: input.row.rank ?? undefined,
    rankStars: input.row.rankStars,
    rankScore: input.row.rankScore ?? undefined,
    selectionStatus: input.row.selectionStatus,
    selectionReason: input.row.selectionReason,
    rankPositionInRole: input.row.rankPositionInRole ?? undefined,
    topNPerRole: input.topNPerRole,
    generatedAt: input.generatedAt,
    generatedByAdmin: input.generatedByAdmin,
    manualOverride: false,
    overrideReason: undefined,
    updatedAt: input.generatedAt,
  };
}

export function mapSavedSelectionRowForDisplay(
  row: {
    playerId: string;
    roleUsed?: string;
    fallbackUsed?: boolean;
    mainRoleSnapshot?: string;
    secondaryRoleSnapshot?: string;
    rankUsed?: string;
    rankStars?: number;
    rankScore?: number;
    selectionStatus: string;
    selectionReason: string;
    rankPositionInRole?: number;
    manualOverride: boolean;
    overrideReason?: string;
  },
  player: {
    name?: string | null;
    nickname?: string | null;
    mainRole?: string | null;
    secondaryRole?: string | null;
    manualEntrySource?: string | null;
  } | null,
): CompetitiveSelectionSavedDisplayRow {
  const selectionStatus = normalizeCompetitiveSelectionStatus(row.selectionStatus);
  const mainRoleSnapshot =
    cleanText(row.mainRoleSnapshot) ||
    cleanText(row.roleUsed) ||
    cleanText(player?.mainRole) ||
    null;
  const secondaryRoleSnapshot =
    cleanText(row.secondaryRoleSnapshot) || cleanText(player?.secondaryRole) || null;
  const roleUsed =
    selectionStatus === "Selected"
      ? cleanText(row.roleUsed) || mainRoleSnapshot || null
      : cleanText(row.roleUsed) || mainRoleSnapshot || null;

  return {
    playerId: String(row.playerId),
    name: cleanText(player?.name),
    nickname: cleanText(player?.nickname),
    mainRole: mainRoleSnapshot,
    secondaryRole: secondaryRoleSnapshot,
    roleUsed,
    fallbackUsed: row.fallbackUsed === true,
    mainRoleSnapshot,
    secondaryRoleSnapshot,
    rank: row.rankUsed ?? null,
    rankStars: row.rankStars ?? 0,
    rankScore: row.rankScore ?? null,
    selectionStatus,
    selectionReason: cleanText(row.selectionReason),
    rankPositionInRole: row.rankPositionInRole ?? null,
    manualOverride: row.manualOverride === true,
    overrideReason: row.overrideReason ?? null,
    manualEntrySource: player?.manualEntrySource ?? null,
  };
}
