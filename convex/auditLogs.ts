// Audit log table — lightweight admin accountability layer.
//
// NOT auth. The `actorLabel` is whatever the admin typed into the
// "Admin aktif" input on the dashboard (default "Admin"). The intent
// is post-hoc traceability ("who promoted that Cadangan and when?")
// across multiple co-admins on the same internal mabar tool, not
// access control.
//
// Payload contract:
//   roomId         room being acted on (required)
//   action         dotted string code (e.g. "team.split",
//                    "player.promote") — kept stable so the
//                    src/lib/audit-log-format.ts mapping stays valid
//   actorLabel     short human label, defaults to "Admin" client-side
//   targetType?    "room" | "player" | "match" | "team"
//   targetId?      stringified id (kept as v.string() so we can hold
//                    Convex Id<...> from any table without casting)
//   targetLabel?   short human description rendered after the action
//                    in the audit panel (e.g. "AquaAir → Ronda Midlane")
//   before?/after? small JSON-ish strings (sanity caps below)
//   createdAt      Date.now() at insert time
//
// Inserts are best-effort — if the call fails the underlying admin
// mutation has already succeeded, so a missed audit log is never a
// blocker. The admin will still see whatever changed on the next
// reactive update.

import { v } from "convex/values";
import { mutation, query } from "./_generated/server";
import { requireAdminAnyCapability, requireAdminCapability } from "./admin_auth";
import { toAdminAuditRow } from "./dataStrip";

const TARGET_LABEL_MAX = 200;
const PAYLOAD_MAX = 500;

function clip(s: string | undefined, max: number): string | undefined {
  if (s === undefined) return undefined;
  if (s.length <= max) return s;
  return s.slice(0, max);
}

export const createAuditLog = mutation({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    action: v.string(),
    actorLabel: v.string(),
    targetType: v.optional(v.string()),
    targetId: v.optional(v.string()),
    targetLabel: v.optional(v.string()),
    before: v.optional(v.string()),
    after: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    await requireAdminAnyCapability(ctx, args.adminToken, [
      "tournament_management",
      "bracket_match",
    ]);
    // Authoritative actor: if the session is linked to a registered
    // admin account (username+password login), use that account's
    // live label/username so the Riwayat reflects the real identity
    // and can't be spoofed via the client-supplied actorLabel. Legacy
    // sessions (no adminId) fall back to the passed label.
    let actorLabel = args.actorLabel || "Admin";
    const session = await ctx.db
      .query("adminSessions")
      .withIndex("by_token", (q) => q.eq("token", args.adminToken))
      .unique();
    if (session?.adminId) {
      const admin = await ctx.db.get(session.adminId);
      if (admin) actorLabel = admin.label || admin.username;
    }
    return await ctx.db.insert("auditLogs", {
      roomId: args.roomId,
      action: args.action,
      actorLabel,
      targetType: args.targetType,
      targetId: args.targetId,
      targetLabel: clip(args.targetLabel, TARGET_LABEL_MAX),
      before: clip(args.before, PAYLOAD_MAX),
      after: clip(args.after, PAYLOAD_MAX),
      createdAt: Date.now(),
    });
  },
});

// Latest-first list, room-scoped, capped to a small page so the
// admin panel stays light. Default limit = 20.
export const listAuditLogsByRoom = query({
  args: {
    adminToken: v.string(),
    roomId: v.id("rooms"),
    limit: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    await requireAdminCapability(ctx, args.adminToken, "tournament_management");
    const limit = Math.max(1, Math.min(args.limit ?? 20, 100));
    const rows = await ctx.db
      .query("auditLogs")
      .withIndex("by_roomId_createdAt", (q) => q.eq("roomId", args.roomId))
      .order("desc")
      .take(limit);
    return rows.map(toAdminAuditRow);
  },
});
