import { ConvexError, v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdmin } from "./admin_auth";

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

const DEFAULTS = {
  registrationStatus: "Open",
  maxPlayers: 50,
  registrationDeadline: "20.50",
  matchTime: "21.00",
  closedMessage: DEFAULT_CLOSED_MESSAGE,
};

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const getSettings = query({
  args: {},
  handler: async (ctx) => {
    // Use the oldest active row as the canonical settings row. We don't
    // auto-create here — queries are read-only. The provider runs
    // `ensureDefaultSettings` once on app boot.
    const rows = await ctx.db.query("mabarSettings").collect();
    if (rows.length === 0) return null;
    rows.sort((a, b) => a.createdAt - b.createdAt);
    return rows[0];
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

export const ensureDefaultSettings = mutation({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db.query("mabarSettings").collect();
    if (rows.length > 0) {
      rows.sort((a, b) => a.createdAt - b.createdAt);
      return rows[0]._id;
    }
    const now = Date.now();
    return await ctx.db.insert("mabarSettings", {
      ...DEFAULTS,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const saveSettings = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("mabarSettings"),
    patch: v.object({
      registrationStatus: v.optional(v.string()),
      maxPlayers: v.optional(v.number()),
      registrationDeadline: v.optional(v.string()),
      matchTime: v.optional(v.string()),
      closedMessage: v.optional(v.string()),
    }),
  },
  handler: async (ctx, { adminToken, id, patch }) => {
    await requireAdmin(ctx, adminToken);
    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("Settings tidak ditemukan.");

    if (
      patch.maxPlayers !== undefined &&
      (!Number.isFinite(patch.maxPlayers) || patch.maxPlayers < 5)
    ) {
      throw new ConvexError("Max players minimal 5.");
    }
    if (
      patch.registrationStatus !== undefined &&
      patch.registrationStatus !== "Open" &&
      patch.registrationStatus !== "Closed"
    ) {
      throw new ConvexError("Registration status harus 'Open' atau 'Closed'.");
    }
    if (patch.closedMessage !== undefined && !patch.closedMessage.trim()) {
      throw new ConvexError("Closed message tidak boleh kosong.");
    }

    await ctx.db.patch(id, {
      ...patch,
      ...(patch.closedMessage !== undefined
        ? { closedMessage: patch.closedMessage.trim() }
        : {}),
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const openRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("mabarSettings") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.patch(id, {
      registrationStatus: "Open",
      updatedAt: Date.now(),
    });
    return null;
  },
});

export const closeRegistration = mutation({
  args: { adminToken: v.string(), id: v.id("mabarSettings") },
  handler: async (ctx, { adminToken, id }) => {
    await requireAdmin(ctx, adminToken);
    await ctx.db.patch(id, {
      registrationStatus: "Closed",
      updatedAt: Date.now(),
    });
    return null;
  },
});
