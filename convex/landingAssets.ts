import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";

const LANDING_SLOT_KEYS = [
  "hero",
  "community",
  "apps",
  "tournament",
  "footer",
  "spotlight",
] as const;

const SLOT_DEFAULTS: Record<
  (typeof LANDING_SLOT_KEYS)[number],
  { label: string; altText: string; caption: string; isActive: boolean }
> = {
  hero: {
    label: "Hero visual",
    altText: "Visual komunitas Pak Login Pak",
    caption: "Visual utama landing page.",
    isActive: true,
  },
  community: {
    label: "Community image",
    altText: "Foto komunitas Pak Login Pak",
    caption: "Momen komunitas dan member PLP.",
    isActive: true,
  },
  apps: {
    label: "Apps preview",
    altText: "Preview PLP Apps",
    caption: "Cuplikan pengalaman aplikasi PLP.",
    isActive: true,
  },
  tournament: {
    label: "Tournament visual",
    altText: "Momen turnamen Pak Login Pak",
    caption: "Mabar, sparring, atau turnamen komunitas.",
    isActive: true,
  },
  footer: {
    label: "Footer CTA visual",
    altText: "Ajakan masuk Pak Login Pak",
    caption: "Visual penutup landing page.",
    isActive: false,
  },
  spotlight: {
    label: "Champion spotlight",
    altText: "Spotlight juara komunitas Pak Login Pak",
    caption: "Visual opsional untuk champion atau highlight.",
    isActive: false,
  },
};

function assertSlotKey(slotKey: string): asserts slotKey is (typeof LANDING_SLOT_KEYS)[number] {
  if (!LANDING_SLOT_KEYS.includes(slotKey as (typeof LANDING_SLOT_KEYS)[number])) {
    throw new ConvexError("Slot landing tidak valid.");
  }
}

function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

async function resolveAssetUrl(
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  ctx: { storage: { getUrl: (storageId: any) => Promise<string | null> } },
  storageId?: unknown,
) {
  return storageId ? await ctx.storage.getUrl(storageId) : null;
}

export const listPublic = query({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("landingImageAssets")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .collect();

    return await Promise.all(
      rows.map(async (row) => ({
        slotKey: row.slotKey,
        label: row.label,
        altText: row.altText,
        caption: row.caption ?? null,
        imageUrl: await resolveAssetUrl(ctx, row.storageId),
      })),
    );
  },
});

export const listAdmin = query({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const rows = await ctx.db.query("landingImageAssets").collect();
    const bySlot = new Map(rows.map((row) => [row.slotKey, row]));

    return await Promise.all(
      LANDING_SLOT_KEYS.map(async (slotKey) => {
        const row = bySlot.get(slotKey);
        const defaults = SLOT_DEFAULTS[slotKey];
        return {
          _id: row ? String(row._id) : null,
          slotKey,
          label: row?.label ?? defaults.label,
          altText: row?.altText ?? defaults.altText,
          caption: row?.caption ?? defaults.caption,
          isActive: row?.isActive ?? defaults.isActive,
          imageUrl: await resolveAssetUrl(ctx, row?.storageId),
          hasImage: Boolean(row?.storageId),
          updatedAt: row?.updatedAt ?? null,
        };
      }),
    );
  },
});

export const generateUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const upsert = mutation({
  args: {
    adminToken: v.string(),
    slotKey: v.string(),
    label: v.string(),
    altText: v.string(),
    caption: v.optional(v.string()),
    isActive: v.boolean(),
    storageId: v.optional(v.id("_storage")),
  },
  handler: async (ctx, args) => {
    const session = await requireAdmin(ctx, args.adminToken);
    assertSlotKey(args.slotKey);
    const label = cleanText(args.label, 56);
    const altText = cleanText(args.altText, 120);
    const caption = args.caption ? cleanText(args.caption, 120) : undefined;

    if (!label) throw new ConvexError("Label slot wajib diisi.");
    if (!altText) throw new ConvexError("Alt text wajib diisi.");

    const existing = await ctx.db
      .query("landingImageAssets")
      .withIndex("by_slotKey", (q) => q.eq("slotKey", args.slotKey))
      .unique();
    const now = Date.now();
    const patch = {
      label,
      altText,
      caption,
      isActive: args.isActive,
      updatedBy: session.label,
      updatedAt: now,
      ...(args.storageId ? { storageId: args.storageId } : {}),
    };

    if (existing) {
      if (args.storageId && existing.storageId) {
        try {
          await ctx.storage.delete(existing.storageId);
        } catch {
          // Best effort; old file may already be gone.
        }
      }
      await ctx.db.patch(existing._id, patch);
      return { id: String(existing._id) };
    }

    const id = await ctx.db.insert("landingImageAssets", {
      slotKey: args.slotKey,
      createdAt: now,
      ...patch,
    });
    return { id: String(id) };
  },
});
