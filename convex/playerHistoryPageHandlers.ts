import type { QueryCtx } from "./_generated/server";
import { requireVerifiedMember } from "./authz";
import type { GetPlayerHistoryPageArgs } from "./playerHistoryHandlerTypes";
import {
  canonicalHistoryCandidates,
  compareHistoryCandidates,
  decodeHistoryCursor,
  encodeHistoryCursor,
  followsCursor,
  matchCandidates,
  MAX_HISTORY_PAGE_SIZE,
  DEFAULT_HISTORY_PAGE_SIZE,
  tournamentCandidates,
} from "./playerHistoryProjection";
import type { HistoryCandidate } from "./playerHistoryProjection";

export const getPlayerHistoryPageHandler = async (
  ctx: QueryCtx,
  args: GetPlayerHistoryPageArgs,
) => {
  const profile = await requireVerifiedMember(ctx, { allowMissing: true });
  if (!profile) return { items: [], nextCursor: null, hasMore: false };
  const cursor = decodeHistoryCursor(args.cursor);
  const limit = Math.min(
    Math.max(Math.trunc(args.limit ?? DEFAULT_HISTORY_PAGE_SIZE), 1),
    MAX_HISTORY_PAGE_SIZE,
  );
  const canonical = await canonicalHistoryCandidates(ctx, profile);
  const visibleCanonical = canonical.candidates.filter((candidate) =>
    followsCursor(candidate, cursor),
  );
  const take = limit + canonical.tournamentIds.size + canonical.matchIds.size + 1;
  const [tournaments, matches] = await Promise.all([
    tournamentCandidates(ctx, profile._id, cursor, take),
    matchCandidates(ctx, profile._id, cursor, take),
  ]);
  const candidates: HistoryCandidate[] = [
    ...visibleCanonical,
    ...tournaments
      .filter((row) => !canonical.tournamentIds.has(row.tournamentId))
      .map((row) => ({
        key: `tournament:${row._id}`,
        type: "tournament" as const,
        timestamp: row.createdAt,
        deterministicKey: row.deterministicKey,
        data: {
          _id: row._id,
          source: "legacy",
          tournamentId: row.tournamentId,
          roomCode: row.roomCode,
          tournamentName: row.tournamentName,
          seasonLabel: row.seasonLabel,
          teamName: row.teamName,
          rosterSnapshot: row.rosterSnapshot,
          playerNameSnapshot: row.playerNameSnapshot,
          mlbbNicknameSnapshot: row.mlbbNicknameSnapshot,
          mlbbIdSnapshot: row.mlbbIdSnapshot,
          role: row.role,
          placement: row.placement,
          resultLabel: row.resultLabel,
          achievementLabels: row.achievementLabels,
          createdAt: row.createdAt,
        },
      })),
    ...matches
      .filter((row) => !canonical.matchIds.has(row.matchId))
      .map((row) => ({
        key: `match:${row._id}`,
        type: "match" as const,
        timestamp: row.createdAt,
        deterministicKey: row.deterministicKey,
        data: {
          _id: row._id,
          source: "legacy",
          tournamentId: row.tournamentId,
          roomCode: row.roomCode,
          matchId: row.matchId,
          teamName: row.teamName,
          opponentTeamName: row.opponentTeamName,
          roundLabel: row.roundLabel,
          bracketStage: row.bracketStage,
          matchDate: row.matchDate,
          scoreFor: row.scoreFor,
          scoreAgainst: row.scoreAgainst,
          result: row.result,
          bestOf: row.bestOf,
          createdAt: row.createdAt,
        },
      })),
  ].sort(compareHistoryCandidates);
  const hasMore = candidates.length > limit;
  const page = candidates.slice(0, limit);
  const last = page.at(-1);
  return {
    items: page.map(({ deterministicKey: _sortKey, ...item }) => item),
    nextCursor:
      hasMore && last
        ? encodeHistoryCursor({
            version: 1,
            timestamp: last.timestamp,
            type: last.type,
            deterministicKey: last.deterministicKey,
          })
        : null,
    hasMore,
  };
};
