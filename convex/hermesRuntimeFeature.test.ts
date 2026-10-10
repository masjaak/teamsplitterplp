import { afterEach, describe, expect, it, vi } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";

const secret = "isolated-runtime-secret";
const args = { secret, agentId: "plp-hermes", featureKey: "admin_bridge" };
afterEach(() => vi.unstubAllEnvs());

// Read gate: authenticated + supported + persisted ON -> enabled;
// persisted OFF, unsupported/unknown, or absent capability -> disabled;
// absent/invalid secret -> rejected. Reads never mutate flags or the outbox.
describe("runtime canonical feature read", () => {
  it.each([undefined, "wrong-secret"])("rejects secret %s", async (configured) => {
    vi.stubEnv("HERMES_HEARTBEAT_SECRET", configured);
    const t = convexTest(schema, convexModules);
    await expect(t.action(anyApi.hermesOps.getFeatureState, args)).rejects.toThrow("heartbeat");
  });

  it.each([true, false])(
    "reads persisted Admin Bridge %s without side effects",
    async (enabled) => {
      vi.stubEnv("HERMES_HEARTBEAT_SECRET", secret);
      const t = convexTest(schema, convexModules);
      await t.run(async (ctx) => {
        await ctx.db.insert("hermesAgents", {
          agentId: args.agentId,
          name: "Isolated",
          capabilities: ["admin_bridge"],
          createdAt: 1,
          updatedAt: 1,
        });
        await ctx.db.insert("hermesFeatureFlags", {
          agentId: args.agentId,
          featureKey: args.featureKey,
          enabled: !enabled,
          updatedAt: 1,
        });
        await ctx.db.insert("hermesFeatureFlags", {
          agentId: args.agentId,
          featureKey: args.featureKey,
          enabled,
          updatedAt: 2,
        });
      });
      const before = await t.run(async (ctx) => ({
        flags: await ctx.db.query("hermesFeatureFlags").collect(),
        outbox: await ctx.db.query("hermesOutboundEvents").collect(),
      }));
      expect(await t.action(anyApi.hermesOps.getFeatureState, args)).toMatchObject({
        enabled,
        configuredEnabled: enabled,
        available: true,
      });
      const after = await t.run(async (ctx) => ({
        flags: await ctx.db.query("hermesFeatureFlags").collect(),
        outbox: await ctx.db.query("hermesOutboundEvents").collect(),
      }));
      expect(after).toEqual(before);
    },
  );

  it.each(["admin_bridge", "unknown", "tournament_write"])(
    "fails closed for unavailable %s",
    async (featureKey) => {
      vi.stubEnv("HERMES_HEARTBEAT_SECRET", secret);
      const t = convexTest(schema, convexModules);
      expect(
        await t.action(anyApi.hermesOps.getFeatureState, { ...args, featureKey }),
      ).toMatchObject({ enabled: false, available: false });
    },
  );
});
