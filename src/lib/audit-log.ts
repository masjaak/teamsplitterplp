// Client-side wrapper around the auditLogs Convex module. Encapsulates
// the "fire & forget" audit-log write so admin call sites don't have
// to think about catch handling — a missed audit entry is never a
// blocker for the user-visible mutation it follows.
//
// Usage:
//   import { logAdminAction } from "@/lib/audit-log";
//   await mutationThatActuallyDoesTheThing();
//   void logAdminAction({
//     roomId,
//     action: "player.promote",
//     targetType: "player",
//     targetId: player.id,
//     targetLabel: `${player.nickname} → ${team}`,
//   });
//
// `actorLabel` is read from localStorage via getAdminLabel() unless
// the caller passes one explicitly (rare; useful for tests).

import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import { getConvexClient } from "./convex";
import { getAdminLabel } from "./admin-session";
import { getAdminToken } from "./admin-auth";
import type { AuditLogRow } from "./audit-log-format";

export type LogAdminActionInput = {
  roomId: Id<"rooms"> | string;
  action: string;
  actorLabel?: string;
  targetType?: "room" | "player" | "match" | "team";
  targetId?: string;
  targetLabel?: string;
  before?: string;
  after?: string;
};

function client() {
  const c = getConvexClient();
  if (!c) throw new Error("Missing Convex environment variable: VITE_CONVEX_URL");
  return c;
}

export async function logAdminAction(input: LogAdminActionInput): Promise<void> {
  try {
    await client().mutation(api.auditLogs.createAuditLog, {
      adminToken: getAdminToken() ?? "",
      roomId: input.roomId as Id<"rooms">,
      action: input.action,
      actorLabel: (input.actorLabel ?? getAdminLabel()).trim() || "Admin",
      targetType: input.targetType,
      targetId: input.targetId,
      targetLabel: input.targetLabel,
      before: input.before,
      after: input.after,
    });
  } catch (err) {
    // Never bubble — audit failures must not break admin actions.
    if (typeof console !== "undefined") {
      console.warn("[audit-log] write failed", err);
    }
  }
}

export async function listAuditLogsByRoom(
  roomId: Id<"rooms"> | string,
  limit = 20,
): Promise<AuditLogRow[]> {
  try {
    const rows = (await client().query(api.auditLogs.listAuditLogsByRoom, {
      adminToken: getAdminToken() ?? "",
      roomId: roomId as Id<"rooms">,
      limit,
    })) as Array<AuditLogRow & { _id: string }>;
    return rows.map((r) => ({
      _id: String(r._id),
      roomId: String(r.roomId),
      action: r.action,
      actorLabel: r.actorLabel,
      targetType: r.targetType,
      targetId: r.targetId,
      targetLabel: r.targetLabel,
      before: r.before,
      after: r.after,
      createdAt: r.createdAt,
    }));
  } catch {
    return [];
  }
}
