import { v } from "convex/values";
import { mutation, query } from "./_generated/server";

// ---------------------------------------------------------------------------
// Queries
// ---------------------------------------------------------------------------

export const listPlayers = query({
  args: {},
  handler: async (ctx) => {
    const players = await ctx.db.query("players").collect();
    return players.sort((a, b) => a.createdAt - b.createdAt);
  },
});

export const getValidPlayerCount = query({
  args: {},
  handler: async (ctx) => {
    const valid = await ctx.db
      .query("players")
      .withIndex("by_isValid", (q) => q.eq("isValid", true))
      .collect();
    return valid.length;
  },
});

// ---------------------------------------------------------------------------
// Mutations
// ---------------------------------------------------------------------------

const PLAYER_FIELDS = {
  name: v.string(),
  nickname: v.string(),
  mainRole: v.string(),
  secondaryRole: v.string(),
  rank: v.string(),
  status: v.string(),
};

function normalize(s: string) {
  return s.trim().toLowerCase();
}

async function findByNicknameCI(
  ctx: { db: { query: (t: "players") => any } },
  nickname: string,
) {
  const target = normalize(nickname);
  // Index is case-sensitive; do CI match in JS.
  const all = await ctx.db.query("players").collect();
  return all.find(
    (p: { nickname: string; _id: unknown }) => normalize(p.nickname) === target,
  );
}

export const submitPlayer = mutation({
  args: PLAYER_FIELDS,
  handler: async (ctx, args) => {
    const name = args.name.trim();
    const nickname = args.nickname.trim();
    if (!name) throw new Error("Nama belum diisi.");
    if (!nickname) throw new Error("Nickname ML belum diisi.");
    if (!args.mainRole) throw new Error("Pilih role utama dulu.");
    if (!args.rank) throw new Error("Pilih rank dulu.");
    if (!args.status) throw new Error("Pilih status dulu.");

    const dup = await findByNicknameCI(ctx, nickname);
    if (dup) throw new Error("Nickname ini sudah masuk list.");

    const now = Date.now();
    return await ctx.db.insert("players", {
      name,
      nickname,
      mainRole: args.mainRole,
      secondaryRole: args.secondaryRole,
      rank: args.rank,
      status: args.status,
      isValid: true,
      createdAt: now,
      updatedAt: now,
    });
  },
});

export const updatePlayer = mutation({
  args: {
    id: v.id("players"),
    patch: v.object({
      name: v.optional(v.string()),
      nickname: v.optional(v.string()),
      mainRole: v.optional(v.string()),
      secondaryRole: v.optional(v.string()),
      rank: v.optional(v.string()),
      status: v.optional(v.string()),
      isValid: v.optional(v.boolean()),
    }),
  },
  handler: async (ctx, { id, patch }) => {
    const existing = await ctx.db.get(id);
    if (!existing) throw new Error("Player tidak ditemukan.");

    const next: Record<string, unknown> = { ...patch, updatedAt: Date.now() };

    if (patch.name !== undefined) {
      const name = patch.name.trim();
      if (!name) throw new Error("Nama tidak boleh kosong.");
      next.name = name;
    }
    if (patch.nickname !== undefined) {
      const nickname = patch.nickname.trim();
      if (!nickname) throw new Error("Nickname tidak boleh kosong.");
      const dup = await findByNicknameCI(ctx, nickname);
      if (dup && dup._id !== id) {
        throw new Error("Nickname ini sudah dipakai player lain.");
      }
      next.nickname = nickname;
    }

    await ctx.db.patch(id, next);
    return null;
  },
});

export const deletePlayer = mutation({
  args: { id: v.id("players") },
  handler: async (ctx, { id }) => {
    await ctx.db.delete(id);
    return null;
  },
});

export const markPlayerValid = mutation({
  args: { id: v.id("players"), isValid: v.boolean() },
  handler: async (ctx, { id, isValid }) => {
    await ctx.db.patch(id, { isValid, updatedAt: Date.now() });
    return null;
  },
});
