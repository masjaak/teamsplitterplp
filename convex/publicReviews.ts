import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./admin_auth";

const ROLE_LABELS = new Set([
  "Member PLP",
  "Captain Team",
  "Admin Turnamen",
  "Roamer Rumahan",
  "Jungler Pulang Kerja",
]);

function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export const listApproved = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .order("desc")
      .take(20);

    return rows
      .filter((row) => row.consentPublic)
      .map((row) => ({
        _id: String(row._id),
        displayName: row.displayName,
        roleLabel: row.roleLabel,
        reviewText: row.reviewText,
        createdAt: row.createdAt,
      }));
  },
});

export const listForAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("publicReviews").collect();
    return rows
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, 30)
      .map((row) => ({
        _id: String(row._id),
        displayName: row.displayName,
        roleLabel: row.roleLabel,
        reviewText: row.reviewText,
        consentPublic: row.consentPublic,
        status: row.status,
        createdAt: row.createdAt,
        updatedAt: row.updatedAt,
      }));
  },
});

export const setStatus = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    status: v.union(v.literal("pending"), v.literal("approved"), v.literal("rejected")),
  },
  handler: async (ctx, { adminToken, id, status }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.patch(id, { status, updatedAt: Date.now() });
    return { id: String(id), status };
  },
});

export const submit = mutation({
  args: {
    clerkUserId: v.string(),
    displayName: v.string(),
    roleLabel: v.string(),
    reviewText: v.string(),
    consentPublic: v.boolean(),
  },
  handler: async (ctx, args) => {
    const clerkUserId = cleanText(args.clerkUserId, 96);
    const displayName = cleanText(args.displayName, 40);
    const roleLabel = cleanText(args.roleLabel, 32);
    const reviewText = cleanText(args.reviewText, 160);

    if (!clerkUserId) throw new Error("User tidak valid.");
    if (!displayName) throw new Error("Display name wajib diisi.");
    if (!ROLE_LABELS.has(roleLabel)) throw new Error("Role label tidak valid.");
    if (reviewText.length < 12) throw new Error("Review minimal 12 karakter.");
    if (!args.consentPublic) throw new Error("Consent publik wajib dicentang.");

    const now = Date.now();
    const existing = await ctx.db
      .query("publicReviews")
      .withIndex("by_clerkUserId", (q) => q.eq("clerkUserId", clerkUserId))
      .first();

    const patch = {
      displayName,
      roleLabel,
      reviewText,
      consentPublic: true,
      status: "pending" as const,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return { id: String(existing._id), status: "pending" };
    }

    const id = await ctx.db.insert("publicReviews", {
      clerkUserId,
      ...patch,
      createdAt: now,
    });

    return { id: String(id), status: "pending" };
  },
});
