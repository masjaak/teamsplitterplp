import { ConvexError } from "convex/values";
import type { Id } from "./_generated/dataModel";
import type { MutationCtx } from "./_generated/server";
import { getHermesFeatureDefinition } from "./hermesOpsModel";
import { newestByUpdatedAt, requiredShortValue, writeEvent } from "./hermesOpsUtils";

type FeatureToggleArgs = {
  agentId: string;
  featureKey: string;
  enabled: boolean;
};

export async function setHermesFeatureEnabled(
  ctx: MutationCtx,
  args: FeatureToggleArgs,
  admin: { adminId: Id<"admins"> },
) {
  const agentId = requiredShortValue(args.agentId, "agentId");
  const featureKey = requiredShortValue(args.featureKey, "featureKey");
  const definition = getHermesFeatureDefinition(featureKey);
  if (!definition) throw new ConvexError("Fitur Hermes tidak dikenal.");
  const agentRows = await ctx.db
    .query("hermesAgents")
    .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
    .take(20);
  const agent = newestByUpdatedAt(agentRows);
  const workerSupportsFeature =
    (featureKey === "admin_bridge" && agent?.capabilities?.includes("admin_bridge")) ||
    (featureKey === "tournament_reminder" && agent?.capabilities?.includes("tournament_reminder"));
  if (!definition.available && !workerSupportsFeature) {
    throw new ConvexError("Fitur Hermes belum terhubung.");
  }

  const now = Date.now();
  const rows = await ctx.db
    .query("hermesFeatureFlags")
    .withIndex("by_agentId_featureKey", (q) =>
      q.eq("agentId", agentId).eq("featureKey", featureKey),
    )
    .take(20);
  const current = newestByUpdatedAt(rows);
  for (const duplicate of rows) {
    if (duplicate._id !== current?._id) await ctx.db.delete(duplicate._id);
  }

  const patch = {
    agentId,
    featureKey,
    enabled: args.enabled,
    updatedAt: now,
    updatedByAdminId: admin.adminId,
  };
  if (current) await ctx.db.patch(current._id, patch);
  else await ctx.db.insert("hermesFeatureFlags", patch);

  await writeEvent(ctx, {
    agentId,
    eventType: "feature_updated",
    category: "control",
    status: "success",
    targetType: "feature",
    targetReference: featureKey,
    message: `${definition.label}: ${args.enabled ? "enabled" : "disabled"}`,
    createdAt: now,
  });

  return { ok: true, featureKey, enabled: args.enabled };
}
