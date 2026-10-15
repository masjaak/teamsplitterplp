import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { HERMES_AGENT_ID } from "./hermesOpsModel";
import { requiredShortValue, shortValue, writeEvent } from "./hermesOpsUtils";
import { requireHermesBridgeEnabled } from "./lib/runtimeEnvironment";

export const TOURNAMENT_EVENT_PREFIX = "tournament_";

type TournamentEventArgs = {
  dedupeKey: string;
  eventType: string;
  message: string;
  deepLink: string;
  matchId?: string;
  scheduleFingerprint?: string;
  matchIds?: string[];
  scheduleFingerprints?: string[];
};

export async function enqueueTournamentEventHandler(
  ctx: MutationCtx,
  args: TournamentEventArgs,
): Promise<{ created: boolean; eventId: Id<"hermesOutboundEvents">; status: string }> {
  requireHermesBridgeEnabled();
  const dedupeKey = requiredShortValue(args.dedupeKey, "dedupeKey");
  const eventType = requiredShortValue(args.eventType, "eventType");
  const message = args.message
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g, " ")
    .trim();
  const deepLink = requiredShortValue(args.deepLink, "deepLink");
  const matchId = shortValue(args.matchId, "matchId");
  const scheduleFingerprint = shortValue(args.scheduleFingerprint, "scheduleFingerprint");
  const matchIds = args.matchIds?.map((value) => requiredShortValue(value, "matchId"));
  const scheduleFingerprints = args.scheduleFingerprints?.map((value) =>
    requiredShortValue(value, "scheduleFingerprint"),
  );
  if (!eventType.startsWith(TOURNAMENT_EVENT_PREFIX)) {
    throw new ConvexError("Event tournament Hermes tidak valid.");
  }
  if (!message || message.length > 4_096) {
    throw new ConvexError("Pesan tournament Hermes tidak valid.");
  }
  if (!deepLink.startsWith("/admin/")) {
    throw new ConvexError("Deep-link Hermes tidak valid.");
  }

  const existing = await ctx.db
    .query("hermesOutboundEvents")
    .withIndex("by_agentId_dedupeKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("dedupeKey", dedupeKey),
    )
    .first();
  if (existing) {
    return { created: false as const, eventId: existing._id, status: existing.status };
  }

  const observedMatchIds = matchIds?.length ? matchIds : matchId ? [matchId] : [];
  const observedFingerprints = scheduleFingerprints?.length
    ? scheduleFingerprints
    : scheduleFingerprint
      ? [scheduleFingerprint]
      : [];
  if (observedMatchIds.length > 0 && observedFingerprints.length > 0) {
    const candidates = await Promise.all(
      (["pending", "retry", "processing"] as const).map((status) =>
        ctx.db
          .query("hermesOutboundEvents")
          .withIndex("by_agentId_status_availableAt", (q) =>
            q.eq("agentId", HERMES_AGENT_ID).eq("status", status),
          )
          .take(100),
      ),
    );
    for (const row of candidates.flat()) {
      if (
        row.eventType.startsWith(TOURNAMENT_EVENT_PREFIX) &&
        (() => {
          const oldMatchIds =
            row.payload.matchIds ?? (row.payload.matchId ? [row.payload.matchId] : []);
          const oldFingerprints =
            row.payload.scheduleFingerprints ??
            (row.payload.scheduleFingerprint ? [row.payload.scheduleFingerprint] : []);
          return oldMatchIds.some((oldMatchId: string, index: number) => {
            const currentIndex = observedMatchIds.indexOf(oldMatchId);
            return (
              currentIndex >= 0 && oldFingerprints[index] !== observedFingerprints[currentIndex]
            );
          });
        })()
      ) {
        await ctx.db.patch(row._id, {
          status: "suppressed",
          availableAt: Date.now(),
          leaseExpiresAt: 0,
          leaseToken: "",
        });
      }
    }
  }

  const flag = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "tournament_reminder"),
    )
    .order("desc")
    .first();
  const enabled = flag?.enabled === true;
  const status = enabled ? ("pending" as const) : ("suppressed" as const);
  const now = Date.now();
  const eventId = await ctx.db.insert("hermesOutboundEvents", {
    agentId: HERMES_AGENT_ID,
    eventType,
    category: "tournament",
    dedupeKey,
    target: "admin_group",
    status,
    payload: {
      displayName: "Tournament Ops",
      deepLink,
      message,
      matchId,
      scheduleFingerprint,
      matchIds: observedMatchIds.length ? observedMatchIds : undefined,
      scheduleFingerprints: observedFingerprints.length ? observedFingerprints : undefined,
    },
    payloadVersion: 2,
    createdAt: now,
    availableAt: now,
    leasedAt: 0,
    leaseExpiresAt: 0,
    leaseToken: "",
    attemptCount: 0,
  });
  await writeEvent(ctx, {
    agentId: HERMES_AGENT_ID,
    eventType: "tournament_outbound",
    category: "delivery",
    status,
    targetType: "admin_group",
    targetReference: dedupeKey,
    message: enabled
      ? "Tournament Ops event queued"
      : "Tournament Reminder disabled; event suppressed",
    createdAt: now,
  });
  return { created: true as const, eventId, status };
}
