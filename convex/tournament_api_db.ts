import { ConvexError } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import { resolveTournamentParticipantIdentity } from "./tournamentParticipantIdentity";
import {
  normalizeStageConfig,
  type StageConfig,
  type TournamentParticipantInput,
  type TournamentStagePlan,
} from "./tournament_management_core";

export type DbCtx = { db: any };
export function parseConfig(value: string): StageConfig {
  try {
    return normalizeStageConfig(JSON.parse(value));
  } catch {
    throw new ConvexError("Konfigurasi stage rusak.");
  }
}
export function rowToPlan(row: any): TournamentStagePlan {
  return {
    order: row.order,
    type: row.type,
    name: row.name,
    status: row.status,
    source: row.order === 1 ? "tournament" : "previous_stage",
    config: parseConfig(row.config),
  } as TournamentStagePlan;
}
export async function getTournament(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournaments">> {
  const tournament = await ctx.db.get(tournamentId);
  if (!tournament) throw new ConvexError("Tournament tidak ditemukan.");
  return tournament;
}
export async function canonicalActor(ctx: DbCtx, session: any): Promise<string> {
  if (session.adminId) {
    const admin = await ctx.db.get(session.adminId);
    if (admin) return admin.label?.trim() || admin.username?.trim() || "Admin";
  }
  return session.label?.trim() || "Admin";
}
export async function writeAudit(
  ctx: DbCtx,
  input: {
    roomId: any;
    tournamentId: any;
    actor: string;
    action: string;
    before?: string;
    after?: string;
  },
) {
  await ctx.db.insert("auditLogs", {
    roomId: input.roomId,
    action: input.action,
    actorLabel: input.actor.slice(0, 100),
    targetType: "tournament",
    targetId: String(input.tournamentId),
    before: input.before?.slice(0, 500),
    after: input.after?.slice(0, 500),
    createdAt: Date.now(),
  });
}
export async function listStages(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournamentStages">[]> {
  const stages = await ctx.db
    .query("tournamentStages")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
  return stages.sort((a: any, b: any) => a.order - b.order);
}
export async function listParticipants(
  ctx: DbCtx,
  tournamentId: Id<"tournaments">,
): Promise<Doc<"tournamentParticipants">[]> {
  const participants = await ctx.db
    .query("tournamentParticipants")
    .withIndex("by_tournamentId", (q: any) => q.eq("tournamentId", tournamentId))
    .collect();
  return participants.sort(
    (a: any, b: any) =>
      (a.seed ?? Number.MAX_SAFE_INTEGER) - (b.seed ?? Number.MAX_SAFE_INTEGER) ||
      a.displayName.localeCompare(b.displayName),
  );
}
export async function listRoomPlayers(ctx: DbCtx, room: Doc<"rooms">): Promise<Doc<"players">[]> {
  const [byRoomId, byRoomCode] = await Promise.all([
    ctx.db
      .query("players")
      .withIndex("by_roomId", (q: any) => q.eq("roomId", room._id))
      .collect(),
    ctx.db
      .query("players")
      .withIndex("by_roomCode", (q: any) => q.eq("roomCode", room.roomCode))
      .collect(),
  ]);
  const seen = new Set<string>();
  return [...byRoomId, ...byRoomCode].filter((player: Doc<"players">) => {
    const id = String(player._id);
    if (seen.has(id)) return false;
    seen.add(id);
    return !player.roomId || player.roomId === room._id;
  });
}
export function registrationProjection(room: any, now = Date.now()) {
  const closeAt = room.registrationAutoCloseAt ?? room.registrationDeadlineAt;
  const closeTime = closeAt ? new Date(closeAt).getTime() : Number.NaN;
  const registrationStartsAt = room.registrationStartsAt
    ? new Date(room.registrationStartsAt).getTime()
    : Number.NaN;
  if (room.status === "Archived")
    return { state: "closed", reason: "archived", autoCloseAt: closeAt };
  if (room.status === "Finished")
    return { state: "closed", reason: "finished", autoCloseAt: closeAt };
  if (room.registrationStartsAt !== undefined && Number.isNaN(registrationStartsAt)) {
    return {
      state: "closed",
      reason: "invalid_start",
      startsAt: room.registrationStartsAt,
      autoCloseAt: closeAt,
    };
  }
  if (Number.isFinite(registrationStartsAt) && registrationStartsAt > now) {
    return {
      state: "closed",
      reason: "not_started",
      startsAt: room.registrationStartsAt,
      autoCloseAt: closeAt,
    };
  }
  if (room.registrationState === "closed") {
    return {
      state: "closed",
      reason: room.registrationClosedReason ?? "manual",
      autoCloseAt: closeAt,
      openedAt: room.registrationOpenedAt,
      closedAt: room.registrationClosedAt,
    };
  }
  if (room.status === "Closed" && room.registrationState === undefined) {
    return { state: "closed", reason: "manual", autoCloseAt: closeAt };
  }
  if (!Number.isNaN(closeTime) && closeTime <= now) {
    return { state: "closed", reason: "deadline", autoCloseAt: closeAt };
  }
  return {
    state: "open",
    reason: undefined,
    autoCloseAt: closeAt,
    openedAt: room.registrationOpenedAt,
  };
}
export async function canonicalPlayerIdentity(ctx: DbCtx, player: any, fallback?: string) {
  return await resolveTournamentParticipantIdentity(ctx, player, fallback);
}
/** One mapping from a stored match to the ranking input, shared by every standings reader. */
export function rankMatchInput(match: Doc<"tournamentMatches">) {
  return {
    participantAId: String(match.participantAId),
    participantBId: String(match.participantBId),
    scoreA: match.scoreA!,
    scoreB: match.scoreB!,
  };
}

/** The official results a group recap was verified against; a score change makes it stale. */
export function killRecapFingerprint(groupMatches: Doc<"tournamentMatches">[]) {
  return groupMatches
    .map((match) => `${match._id}:${match.scoreA}-${match.scoreB}`)
    .sort()
    .join("|");
}

/** One group's ranking input: its finished matches plus the verified Kill Diff recap. */
export function groupRankingInput(
  stage: Doc<"tournamentStages">,
  group: string,
  groupIds: Set<string>,
  finishedMatches: Doc<"tournamentMatches">[],
) {
  const matches = finishedMatches.filter(
    (match) =>
      groupIds.has(String(match.participantAId)) && groupIds.has(String(match.participantBId)),
  );
  const entry = stage.killRecap?.find((candidate) => candidate.group === group);
  const recap = new Map((entry?.rows ?? []).map((row) => [String(row.participantId), row]));
  return {
    matches: matches.map(rankMatchInput),
    killDiffByParticipant: Object.fromEntries(
      [...recap].map(([id, row]) => [id, row.killsFor - row.killsAgainst]),
    ),
    recap,
    recapIssue: !entry
      ? ("missing" as const)
      : entry.resultFingerprint === killRecapFingerprint(matches)
        ? undefined
        : ("stale" as const),
  };
}

export async function listStageMatches(
  ctx: DbCtx,
  stageId: Id<"tournamentStages">,
): Promise<Doc<"tournamentMatches">[]> {
  const matches = await ctx.db
    .query("tournamentMatches")
    .withIndex("by_stageId", (q: any) => q.eq("stageId", stageId))
    .collect();
  return matches.sort((a: any, b: any) => a.round - b.round || a.matchNumber - b.matchNumber);
}
export function coreParticipant(row: any): TournamentParticipantInput {
  return {
    id: String(row._id),
    displayName: row.displayName,
    sourcePlayerId: row.sourcePlayerId ? String(row.sourcePlayerId) : undefined,
    sourceTeamName: row.sourceTeamName,
    seed: row.seed,
    group: row.group,
  };
}

export async function stageParticipantRows(
  ctx: DbCtx,
  tournamentId: any,
  stage: any,
): Promise<any[]> {
  if (stage.participantIds?.length) {
    const rows = await Promise.all(stage.participantIds.map((id: any) => ctx.db.get(id)));
    return rows.filter(Boolean);
  }
  if (stage.order > 1) {
    throw new ConvexError(
      "Stage lanjutan belum memiliki qualifier. Selesaikan stage sebelumnya dan konfirmasi advancement.",
    );
  }
  const rows = await listParticipants(ctx, tournamentId);
  return rows.filter((participant: any) => participant.status === "selected");
}
