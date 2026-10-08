import { v } from "convex/values";

export const adminQueryArgs = { adminToken: v.string() };

export const adminTournamentQueryArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
};
