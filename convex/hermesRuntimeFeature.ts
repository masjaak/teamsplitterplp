import { ConvexError, v } from "convex/values";
import type { ActionCtx, QueryCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import { resolveHermesFeatureState } from "./hermesOpsModel";
import { constantTimeEqual, HEARTBEAT_AUTH_ERROR, newestByUpdatedAt } from "./hermesOpsUtils";
import { requireHermesBridgeEnabled } from "./lib/runtimeEnvironment";

export const runtimeFeatureValidator = v.object({
  agentId: v.string(),
  featureKey: v.string(),
  enabled: v.boolean(),
  configuredEnabled: v.boolean(),
  available: v.boolean(),
});

export async function readRuntimeFeature(
  ctx: QueryCtx,
  { agentId, featureKey }: { agentId: string; featureKey: string },
) {
  const [agents, flags] = await Promise.all([
    ctx.db
      .query("hermesAgents")
      .withIndex("by_agentId", (q) => q.eq("agentId", agentId))
      .take(20),
    ctx.db
      .query("hermesFeatureFlags")
      .withIndex("by_agentId_featureKey", (q) =>
        q.eq("agentId", agentId).eq("featureKey", featureKey),
      )
      .take(20),
  ]);
  const feature = resolveHermesFeatureState(
    agentId,
    flags,
    newestByUpdatedAt(agents)?.capabilities,
  ).find((row) => row.featureKey === featureKey);
  return {
    agentId,
    featureKey,
    enabled: feature?.enabled ?? false,
    configuredEnabled: feature?.configuredEnabled ?? false,
    available: feature?.available ?? false,
  };
}

export const runtimeFeatureQuery = {
  args: { agentId: v.string(), featureKey: v.string() },
  returns: runtimeFeatureValidator,
  handler: readRuntimeFeature,
};

// External worker adapter: secret admission precedes the read-only canonical projection.
export const runtimeFeatureAction = {
  args: { secret: v.string(), agentId: v.string(), featureKey: v.string() },
  returns: runtimeFeatureValidator,
  handler: async (
    ctx: ActionCtx,
    args: { secret: string; agentId: string; featureKey: string },
  ): Promise<Awaited<ReturnType<typeof readRuntimeFeature>>> => {
    const configuredSecret = process.env.HERMES_HEARTBEAT_SECRET;
    if (!configuredSecret || !constantTimeEqual(args.secret, configuredSecret)) {
      throw new ConvexError(HEARTBEAT_AUTH_ERROR);
    }
    requireHermesBridgeEnabled();
    return await ctx.runQuery(internal.hermesOps._getFeatureState, {
      agentId: args.agentId,
      featureKey: args.featureKey,
    });
  },
};
