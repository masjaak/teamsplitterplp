import { v } from "convex/values";

export const updateSettingsArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  name: v.string(),
  matchAt: v.string(),
  registrationDeadlineAt: v.string(),
  timezoneLabel: v.string(),
};

export const repairFutureArchivedRoomArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  dryRun: v.boolean(),
};
