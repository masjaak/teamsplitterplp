import { v } from "convex/values";

export const previewPermanentDeleteArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
};

export const deletePermanentArgs = {
  adminToken: v.string(),
  tournamentId: v.id("tournaments"),
  previewToken: v.string(),
};
