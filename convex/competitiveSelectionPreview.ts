import { ConvexError } from "convex/values";
import {
  COMPETITIVE_CORE_ROLES,
  COMPETITIVE_ROOM_ROLES,
  cleanRankStars,
  cleanText,
  getCompetitiveRankScore,
  getFinalCompetitiveRankScore,
  isCompetitiveRoomRole,
} from "./competitiveSelectionModel";
import type {
  CompetitiveSelectionPlayer,
  CompetitiveSelectionPreviewRow,
  CompetitiveSelectionStatus,
} from "./competitiveSelectionModel";

export function normalizeCompetitiveSelectionStatus(value: unknown): CompetitiveSelectionStatus {
  if (
    value === "Selected" ||
    value === "Waitlist" ||
    value === "Needs Review" ||
    value === "Eliminated"
  ) {
    return value;
  }
  throw new ConvexError("Status seleksi tidak valid.");
}

export function getCompetitiveSelectionPatch(input: {
  selectionStatus: CompetitiveSelectionStatus;
  overrideReason?: string;
  resetOverride?: boolean;
  now: number;
}) {
  return {
    selectionStatus: normalizeCompetitiveSelectionStatus(input.selectionStatus),
    manualOverride: input.resetOverride === true ? false : true,
    overrideReason: input.resetOverride === true ? undefined : cleanText(input.overrideReason),
    updatedAt: input.now,
  };
}

function needsReviewRow(
  player: CompetitiveSelectionPlayer,
  reason: string,
  rankScore: number | null,
): CompetitiveSelectionPreviewRow {
  const mainRole = cleanText(player.mainRole) || null;
  const secondaryRole = cleanText(player.secondaryRole) || null;
  return {
    playerId: String(player._id),
    name: cleanText(player.name),
    nickname: cleanText(player.nickname),
    mainRole,
    secondaryRole,
    roleUsed: null,
    fallbackUsed: false,
    mainRoleSnapshot: mainRole,
    secondaryRoleSnapshot: secondaryRole,
    rank: cleanText(player.rank) || null,
    rankStars: cleanRankStars(player.rankStars, cleanText(player.rank) || null),
    rankScore,
    selectionStatus: "Needs Review",
    selectionReason: reason,
    rankPositionInRole: null,
    manualEntrySource: player.manualEntrySource ?? null,
  };
}

function selectedOrWaitlistReason(
  status: "Selected" | "Waitlist",
  position: number,
  role: string,
  topNPerRole: number,
): string {
  if (status === "Selected") {
    return `Peringkat ${position} ${role}, masuk top ${topNPerRole} berdasarkan rank.`;
  }
  return `Peringkat ${position} ${role}, di luar top ${topNPerRole}.`;
}

type CompetitiveSelectionCandidate = CompetitiveSelectionPlayer & {
  mainRole: string;
  secondaryRoleSnapshot: string | null;
  rank: string;
  rankScore: number;
  finalScore: number;
  rankStars: number;
};

function sortSelectionCandidates(
  candidates: CompetitiveSelectionCandidate[],
): CompetitiveSelectionCandidate[] {
  return [...candidates].sort((a, b) => {
    if (b.finalScore !== a.finalScore) return b.finalScore - a.finalScore;
    if (b.rankStars !== a.rankStars) return b.rankStars - a.rankStars;
    const aCreated = typeof a.createdAt === "number" ? a.createdAt : Number.MAX_SAFE_INTEGER;
    const bCreated = typeof b.createdAt === "number" ? b.createdAt : Number.MAX_SAFE_INTEGER;
    if (aCreated !== bCreated) return aCreated - bCreated;
    return String(a._id).localeCompare(String(b._id));
  });
}

function previewRow(input: {
  player: CompetitiveSelectionCandidate;
  selectionStatus: "Selected" | "Waitlist";
  selectionReason: string;
  rankPositionInRole: number;
  roleUsed: string | null;
  fallbackUsed: boolean;
}): CompetitiveSelectionPreviewRow {
  return {
    playerId: String(input.player._id),
    name: cleanText(input.player.name),
    nickname: cleanText(input.player.nickname),
    mainRole: input.player.mainRole,
    secondaryRole: input.player.secondaryRoleSnapshot,
    roleUsed: input.roleUsed,
    fallbackUsed: input.fallbackUsed,
    mainRoleSnapshot: input.player.mainRole,
    secondaryRoleSnapshot: input.player.secondaryRoleSnapshot,
    rank: input.player.rank,
    rankStars: input.player.rankStars,
    rankScore: input.player.finalScore,
    selectionStatus: input.selectionStatus,
    selectionReason: input.selectionReason,
    rankPositionInRole: input.rankPositionInRole,
    manualEntrySource: input.player.manualEntrySource ?? null,
  };
}

export function previewCompetitiveSelection(
  players: CompetitiveSelectionPlayer[],
  options: { topNPerRole?: number } = {},
): CompetitiveSelectionPreviewRow[] {
  const topNPerRole = Math.max(1, Math.floor(options.topNPerRole ?? 3));
  const needsReview: CompetitiveSelectionPreviewRow[] = [];
  const groups = new Map<string, CompetitiveSelectionCandidate[]>();

  for (const player of players) {
    if (player.isValid === false || cleanText(player.status) === "Invalid") continue;

    const mainRole = cleanText(player.mainRole);
    const secondaryRole = cleanText(player.secondaryRole) || null;
    const rank = cleanText(player.rank);
    const rankScore = getCompetitiveRankScore(rank);

    if (!mainRole) {
      needsReview.push(needsReviewRow(player, "Role utama belum diisi.", rankScore));
      continue;
    }
    if (!isCompetitiveRoomRole(mainRole)) {
      needsReview.push(
        needsReviewRow(player, "Role utama tidak valid untuk seleksi kompetitif.", rankScore),
      );
      continue;
    }
    if (!rank) {
      needsReview.push(needsReviewRow(player, "Rank belum diisi.", null));
      continue;
    }
    if (rankScore === null) {
      needsReview.push(needsReviewRow(player, "Rank tidak valid untuk seleksi kompetitif.", null));
      continue;
    }

    const rankStars = cleanRankStars(player.rankStars, rank);
    const finalScore = getFinalCompetitiveRankScore(rankScore, rankStars);
    const group = groups.get(mainRole) ?? [];
    group.push({
      ...player,
      mainRole,
      secondaryRoleSnapshot: secondaryRole,
      rank,
      rankScore,
      finalScore,
      rankStars,
    });
    groups.set(mainRole, group);
  }

  const preview: CompetitiveSelectionPreviewRow[] = [];
  const mainRoleLosers: Array<{ player: CompetitiveSelectionCandidate; mainPosition: number }> = [];
  const selectedCountByRole = new Map<string, number>();
  const roleOrder = COMPETITIVE_ROOM_ROLES as readonly string[];
  for (const role of roleOrder) {
    const group = sortSelectionCandidates(groups.get(role) ?? []);

    group.forEach((player, index) => {
      const position = index + 1;
      if (position <= topNPerRole) {
        selectedCountByRole.set(role, (selectedCountByRole.get(role) ?? 0) + 1);
        preview.push(
          previewRow({
            player,
            selectionStatus: "Selected",
            selectionReason: selectedOrWaitlistReason("Selected", position, role, topNPerRole),
            rankPositionInRole: position,
            roleUsed: role,
            fallbackUsed: false,
          }),
        );
        return;
      }
      mainRoleLosers.push({ player, mainPosition: position });
    });
  }

  for (const { player, mainPosition } of mainRoleLosers) {
    const secondaryRole = player.secondaryRoleSnapshot;
    if (!secondaryRole) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama penuh, role cadangan belum diisi.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    if (!(COMPETITIVE_CORE_ROLES as readonly string[]).includes(secondaryRole)) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama penuh, role cadangan tidak valid.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    const secondaryCount = selectedCountByRole.get(secondaryRole) ?? 0;
    if (secondaryCount >= topNPerRole) {
      preview.push(
        previewRow({
          player,
          selectionStatus: "Waitlist",
          selectionReason: "Role utama dan role cadangan penuh.",
          rankPositionInRole: mainPosition,
          roleUsed: null,
          fallbackUsed: false,
        }),
      );
      continue;
    }

    const fallbackPosition = secondaryCount + 1;
    selectedCountByRole.set(secondaryRole, fallbackPosition);
    preview.push(
      previewRow({
        player,
        selectionStatus: "Selected",
        selectionReason: "Role utama penuh, masuk lewat role cadangan.",
        rankPositionInRole: fallbackPosition,
        roleUsed: secondaryRole,
        fallbackUsed: true,
      }),
    );
  }

  needsReview.sort((a, b) => a.playerId.localeCompare(b.playerId));
  return [...preview, ...needsReview];
}
