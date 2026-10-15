import { v } from "convex/values";
export const previewCapacityChangeArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  capacity: v.number(),
  expectedRevision: v.number(),
};
export const applyCapacityChangeArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  capacity: v.number(),
  expectedRevision: v.number(),
  fingerprint: v.string(),
  confirm: v.boolean(),
  reason: v.string(),
};
