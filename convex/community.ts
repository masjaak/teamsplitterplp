// Phase 2 — Community Settings (singleton).
//
// Holds Home-tab content that admins can edit without redeploying:
// hero banner image, intro copy, sosmed links, admin WhatsApp number,
// and the Season 1 champion showcase.
//
// Singleton pattern: at most one row in the table. `getCommunitySettings`
// returns the first row if any, else null. `upsertCommunitySettings`
// creates the row on first call, then patches it.

import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getCommunitySettings = query({
  args: {},
  handler: async (ctx) => {
    const row = await ctx.db.query("communitySettings").first();
    if (!row) return null;
    // Resolve storage IDs → public URLs.
    const [heroImageUrl, championPhotoUrl] = await Promise.all([
      row.heroImageStorageId
        ? ctx.storage.getUrl(row.heroImageStorageId)
        : Promise.resolve(null),
      row.championPhotoStorageId
        ? ctx.storage.getUrl(row.championPhotoStorageId)
        : Promise.resolve(null),
    ]);
    return {
      _id: row._id,
      heroImageUrl,
      introText: row.introText ?? null,
      sosmedLinks: row.sosmedLinks ?? [],
      adminWhatsappNumber: row.adminWhatsappNumber ?? null,
      championPhotoUrl,
      championTeamName: row.championTeamName ?? null,
      championCaption: row.championCaption ?? null,
      updatedAt: row.updatedAt ?? null,
    };
  },
});

// ---------------------------------------------------------------------------
// Mutations (all admin-gated)
// ---------------------------------------------------------------------------

const SOSMED_PLATFORMS = [
  "discord",
  "instagram",
  "threads",
  "youtube",
  "tiktok",
] as const;

function ensureRow(
  ctx: { db: { query: (t: string) => unknown } },
): Promise<unknown> {
  // Helper: get first row OR null. Caller decides insert vs patch.
  return (
    ctx.db.query("communitySettings") as unknown as {
      first: () => Promise<unknown>;
    }
  ).first();
}

export const upsertCommunitySettings = mutation({
  args: {
    adminToken: v.string(),
    introText: v.optional(v.string()),
    sosmedLinks: v.optional(
      v.array(
        v.object({
          platform: v.string(),
          username: v.string(),
          url: v.string(),
        }),
      ),
    ),
    adminWhatsappNumber: v.optional(v.string()),
    championTeamName: v.optional(v.string()),
    championCaption: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdmin(ctx, args.adminToken);

    // Validate sosmed entries.
    if (args.sosmedLinks) {
      for (const item of args.sosmedLinks) {
        if (!SOSMED_PLATFORMS.includes(item.platform as never)) {
          throw new ConvexError(
            `Platform sosmed tidak valid: ${item.platform}`,
          );
        }
        if (!item.url.match(/^https?:\/\//)) {
          throw new ConvexError(`URL ${item.platform} harus lengkap (mulai http://).`);
        }
      }
    }

    // WhatsApp number — basic shape check (digits + optional +).
    if (
      args.adminWhatsappNumber !== undefined &&
      args.adminWhatsappNumber !== "" &&
      !/^\+?\d{8,15}$/.test(args.adminWhatsappNumber.replace(/\s|-/g, ""))
    ) {
      throw new ConvexError(
        "Nomor WhatsApp admin gak valid. Format: +628xxxxxxxxxx",
      );
    }

    const existing = (await ctx.db.query("communitySettings").first()) as
      | { _id: import("./_generated/dataModel").Id<"communitySettings"> }
      | null;
    const now = Date.now();

    const patch = {
      introText: args.introText?.trim() || undefined,
      sosmedLinks: args.sosmedLinks,
      adminWhatsappNumber: args.adminWhatsappNumber?.trim() || undefined,
      championTeamName: args.championTeamName?.trim() || undefined,
      championCaption: args.championCaption?.trim() || undefined,
      updatedAt: now,
    };

    if (existing) {
      await ctx.db.patch(existing._id, patch);
      return { id: existing._id };
    }
    const id = await ctx.db.insert("communitySettings", patch);
    return { id };
  },
});

/** Step 1 of hero image upload — returns one-shot signed URL. */
export const generateCommunityImageUploadUrl = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    return await ctx.storage.generateUploadUrl();
  },
});

export const setHeroImage = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("communitySettings").first();
    const now = Date.now();
    if (existing) {
      // Delete previous image to keep storage clean.
      if (existing.heroImageStorageId) {
        try {
          await ctx.storage.delete(existing.heroImageStorageId);
        } catch {
          // best-effort
        }
      }
      await ctx.db.patch(existing._id, {
        heroImageStorageId: storageId,
        updatedAt: now,
      });
      return { id: existing._id };
    }
    const id = await ctx.db.insert("communitySettings", {
      heroImageStorageId: storageId,
      updatedAt: now,
    });
    return { id };
  },
});

export const clearHeroImage = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("communitySettings").first();
    if (!existing || !existing.heroImageStorageId) return null;
    try {
      await ctx.storage.delete(existing.heroImageStorageId);
    } catch {
      // best-effort
    }
    await ctx.db.patch(existing._id, {
      heroImageStorageId: undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const setChampionPhoto = mutation({
  args: {
    adminToken: v.string(),
    storageId: v.id("_storage"),
  },
  handler: async (ctx, { adminToken, storageId }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("communitySettings").first();
    const now = Date.now();
    if (existing) {
      if (existing.championPhotoStorageId) {
        try {
          await ctx.storage.delete(existing.championPhotoStorageId);
        } catch {
          // best-effort
        }
      }
      await ctx.db.patch(existing._id, {
        championPhotoStorageId: storageId,
        updatedAt: now,
      });
      return { id: existing._id };
    }
    const id = await ctx.db.insert("communitySettings", {
      championPhotoStorageId: storageId,
      updatedAt: now,
    });
    return { id };
  },
});

export const clearChampionPhoto = mutation({
  args: { adminToken: v.string() },
  handler: async (ctx, { adminToken }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.query("communitySettings").first();
    if (!existing || !existing.championPhotoStorageId) return null;
    try {
      await ctx.storage.delete(existing.championPhotoStorageId);
    } catch {
      // best-effort
    }
    await ctx.db.patch(existing._id, {
      championPhotoStorageId: undefined,
      updatedAt: Date.now(),
    });
    return null;
  },
});

// Re-export sosmed enum for the frontend admin form.
export const COMMUNITY_SOSMED_PLATFORMS = SOSMED_PLATFORMS;
