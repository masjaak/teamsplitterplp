import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import {
  getCalendarEngagementSummaryHandler,
  getPlayerHistoryHandler,
  logCalendarEngagementHandler,
} from "./playerHistoryMemberHandlers";
import { getPlayerHistoryPageHandler } from "./playerHistoryPageHandlers";
import { DEFAULT_HISTORY_PAGE_SIZE, MAX_HISTORY_PAGE_SIZE } from "./playerHistoryProjection";
import {
  adminBackfillTournamentHistoryHandler,
  getUnmatchedPlayersHandler,
  ignoreUnmatchedPlayerHandler,
  linkUnmatchedPlayerHandler,
} from "./playerHistoryAdminHandlers";

export { DEFAULT_HISTORY_PAGE_SIZE, MAX_HISTORY_PAGE_SIZE };

export const logCalendarEngagement = mutation({
  args: {
    roomId: v.id("rooms"),
    format: v.union(v.literal("google"), v.literal("ics")),
  },
  handler: logCalendarEngagementHandler,
});

export const getCalendarEngagementSummary = query({
  args: { adminToken: v.string() },
  handler: getCalendarEngagementSummaryHandler,
});

export const getPlayerHistory = query({
  args: {},
  handler: getPlayerHistoryHandler,
});

export const getPlayerHistoryPage = query({
  args: {
    cursor: v.optional(v.string()),
    limit: v.optional(v.number()),
    // Deprecated compatibility input. Authorization always comes from ctx.auth.
    clerkUserId: v.optional(v.string()),
  },
  handler: getPlayerHistoryPageHandler,
});

export const adminBackfillTournamentHistory = mutation({
  args: {
    adminToken: v.string(),
    dryRun: v.optional(v.boolean()),
    roomCode: v.optional(v.string()),
  },
  handler: adminBackfillTournamentHistoryHandler,
});

export const getUnmatchedPlayers = query({
  args: { adminToken: v.string() },
  handler: getUnmatchedPlayersHandler,
});

export const linkUnmatchedPlayer = mutation({
  args: {
    adminToken: v.string(),
    historyId: v.id("playerTournamentHistory"),
    profileId: v.id("profiles"),
  },
  handler: linkUnmatchedPlayerHandler,
});

export const ignoreUnmatchedPlayer = mutation({
  args: {
    adminToken: v.string(),
    historyId: v.id("playerTournamentHistory"),
  },
  handler: ignoreUnmatchedPlayerHandler,
});
