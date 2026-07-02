import { mutation, query } from "./_generated/server";
import { v } from "convex/values";
import { requireAdmin } from "./admin_auth";
import { requireCurrentClerkUserId } from "./authz";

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

function cleanPublicTag(value: string | undefined) {
  const tag = cleanText(value ?? "", 40);
  if (!tag) return undefined;
  return tag.startsWith("@") ? tag : `@${tag}`;
}

function cleanAvatarUrl(value: string | undefined) {
  const raw = cleanText(value ?? "", 300);
  if (!raw) return undefined;
  try {
    const url = new URL(raw);
    if (url.protocol !== "https:") return undefined;
    return url.toString();
  } catch {
    return undefined;
  }
}

export const listApproved = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "approved"))
      .order("desc")
      .take(40);

    return rows
      .filter((row) => row.consentPublic && row.isVisible !== false)
      .sort(
        (a, b) =>
          (b.approvedAt ?? b.updatedAt ?? b.createdAt) -
          (a.approvedAt ?? a.updatedAt ?? a.createdAt),
      )
      .slice(0, 20)
      .map((row) => ({
        displayName: row.displayName,
        publicTag: row.publicTag,
        avatarUrl: row.avatarUrl,
        roleLabel: row.roleLabel,
        reviewText: row.reviewText,
        isVisible: row.isVisible !== false,
        approvedAt: row.approvedAt,
        createdAt: row.createdAt,
      }));
  },
});

export const pendingCount = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db
      .query("publicReviews")
      .withIndex("by_status", (q) => q.eq("status", "pending"))
      .collect();
    return rows.length;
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
        publicTag: row.publicTag,
        avatarUrl: row.avatarUrl,
        roleLabel: row.roleLabel,
        reviewText: row.reviewText,
        consentPublic: row.consentPublic,
        status: row.status,
        isVisible: row.isVisible !== false,
        approvedAt: row.approvedAt,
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
    const now = Date.now();
    await ctx.db.patch(id, {
      status,
      updatedAt: now,
      ...(status === "approved" ? { approvedAt: now, isVisible: true } : {}),
    });
    return { id: String(id), status };
  },
});

export const setVisibility = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("publicReviews"),
    isVisible: v.boolean(),
  },
  handler: async (ctx, { adminToken, id, isVisible }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.patch(id, {
      isVisible,
      updatedAt: Date.now(),
    });
    return { id: String(id), isVisible };
  },
});

export const submit = mutation({
  args: {
    clerkUserId: v.string(),
    displayName: v.string(),
    publicTag: v.optional(v.string()),
    avatarUrl: v.optional(v.string()),
    roleLabel: v.string(),
    reviewText: v.string(),
    consentPublic: v.boolean(),
  },
  handler: async (ctx, args) => {
    const clerkUserId = await requireCurrentClerkUserId(ctx);
    const displayName = cleanText(args.displayName, 40);
    const publicTag = cleanPublicTag(args.publicTag);
    const avatarUrl = cleanAvatarUrl(args.avatarUrl);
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
      ...(publicTag ? { publicTag } : {}),
      avatarUrl,
      roleLabel,
      reviewText,
      consentPublic: true,
      status: "pending" as const,
      isVisible: false,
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
