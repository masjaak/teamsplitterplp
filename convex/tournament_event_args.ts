import { v } from "convex/values";

export const createEventArgs = {
  adminToken: v.string(),
  idempotencyKey: v.string(),
  name: v.string(),
  competitionType: v.union(v.literal("5v5"), v.literal("1vs1")),
  capacity: v.number(),
  formatPreset: v.union(
    v.literal("round_robin"),
    v.literal("single_elimination"),
    v.literal("double_elimination"),
    v.literal("round_robin_to_single"),
    v.literal("round_robin_to_double"),
    v.literal("group_to_single"),
  ),
  matchAt: v.string(),
  registrationStartsAt: v.string(),
  registrationDeadlineAt: v.string(),
  timezoneLabel: v.union(v.literal("WIB"), v.literal("WITA"), v.literal("WIT")),
  openRegistration: v.optional(v.boolean()),
  // "squad": captains register named squads with a logo; admins approve up to `capacity`.
  registrationMode: v.optional(v.literal("squad")),
  squadMaxSubstitutes: v.optional(v.number()),
  // Isolated QA event: unlisted for members, excluded from stats, purgeable from Trash.
  testEvent: v.optional(v.boolean()),
  bestOf: v.optional(v.number()),
  // Elimination-stage best-of when it differs from the group stage (e.g. BO1 groups, BO3 playoffs).
  playoffBestOf: v.optional(v.number()),
  finalBestOf: v.optional(v.number()),
  matchTime: v.optional(v.string()),
  registrationDeadline: v.optional(v.string()),
  closedMessage: v.optional(v.string()),
  customRoomCode: v.optional(v.string()),
};
