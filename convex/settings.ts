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


// ---------------------------------------------------------------------------
// Portal maintenance toggle — Hybrid C scope.
// Public homepage + room registration are gated by the PortalGate when
// status === "maintenance"; bracket / distribution-map / team-detail
// routes stay open. Admin always passes. The frontend PortalGate
// component reads `getSettings` reactively, this mutation flips the
// flag.
// ---------------------------------------------------------------------------

const PORTAL_STATUSES = ["open", "maintenance"] as const;
const PORTAL_MESSAGE_MAX = 120;
const PORTAL_SUBTEXT_MAX = 240;

export const setPortalStatus = mutation({
  args: {
    adminToken: v.string(),
    id: v.id("mabarSettings"),
    status: v.string(), // "open" | "maintenance"
    message: v.optional(v.string()),
    subtext: v.optional(v.string()),
  },
  handler: async (ctx, { adminToken, id, status, message, subtext }) => {
    await requireAdmin(ctx, adminToken);

    const normalized = status.trim().toLowerCase();
    if (!PORTAL_STATUSES.includes(normalized as (typeof PORTAL_STATUSES)[number])) {
      throw new ConvexError("Status portal harus 'open' atau 'maintenance'.");
    }
    if (message !== undefined && message.length > PORTAL_MESSAGE_MAX) {
      throw new ConvexError(
        `Pesan portal terlalu panjang (max ${PORTAL_MESSAGE_MAX} karakter).`,
      );
    }
    if (subtext !== undefined && subtext.length > PORTAL_SUBTEXT_MAX) {
      throw new ConvexError(
        `Detail portal terlalu panjang (max ${PORTAL_SUBTEXT_MAX} karakter).`,
      );
    }

    const existing = await ctx.db.get(id);
    if (!existing) throw new ConvexError("Settings tidak ditemukan.");

    await ctx.db.patch(id, {
      portalStatus: normalized,
      portalMessage: message?.trim() || undefined,
      portalSubtext: subtext?.trim() || undefined,
      portalUpdatedAt: Date.now(),
      updatedAt: Date.now(),
    });
    return null;
  },
});
