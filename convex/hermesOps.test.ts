import { describe, expect, it } from "vitest";
import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";
import {
  HERMES_AGENT_ID,
  HERMES_FEATURE_REGISTRY,
  getHermesRuntimeHealth,
  resolveHermesFeatureState,
} from "./hermesOpsModel";

const NOW = 10_000_000;
const ADMIN_TOKEN = "hermes-admin-session-token";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedAdmin(t: ReturnType<typeof createTest>) {
  await t.run(async (ctx) => {
    const now = Date.now();
    const adminId = await ctx.db.insert("admins", {
      username: "hermes-admin",
      passwordHash: "test",
      salt: "test",
      iterations: 1,
      label: "Hermes Admin",
      createdAt: now,
    });
    await createTestSuperadmin(ctx, ADMIN_TOKEN, { label: "Hermes Admin" });
  });
}

// Runtime state machine:
// unknown --(first valid heartbeat)--> online
// online --(heartbeat age > 2m)--> degraded
// degraded --(heartbeat age > 5m)--> offline
// Any state --(no heartbeat)--> unknown.
describe("Hermes runtime health state machine", () => {
  it.each([
    ["no heartbeat", undefined, "unknown"],
    ["fresh heartbeat", NOW - 2 * 60_000, "online"],
    ["stale heartbeat", NOW - 2 * 60_000 - 1, "degraded"],
    ["offline heartbeat", NOW - 5 * 60_000 - 1, "offline"],
  ])("maps %s using server time", (_label, lastHeartbeatAt, expected) => {
    expect(getHermesRuntimeHealth(lastHeartbeatAt, NOW)).toBe(expected);
  });

  it("uses the supplied server time rather than a browser timestamp", () => {
    expect(getHermesRuntimeHealth(NOW - 30_000, NOW)).toBe("online");
    expect(getHermesRuntimeHealth(NOW - 30_000, NOW + 6 * 60_000)).toBe("offline");
  });
});

describe("Hermes feature registry", () => {
  it("keeps current community features enabled and future writes unavailable", () => {
    expect(HERMES_FEATURE_REGISTRY.map((feature) => feature.featureKey)).toEqual([
      "community_collector",
      "welcomer",
      "daily_summary",
      "weekly_summary",
      "admin_bridge",
      "chat_learning",
      "tournament_reminder",
      "tournament_write",
    ]);
    expect(HERMES_FEATURE_REGISTRY.slice(0, 4)).toEqual(
      expect.arrayContaining([expect.objectContaining({ available: true, defaultEnabled: true })]),
    );
    expect(HERMES_FEATURE_REGISTRY.slice(4)).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ featureKey: "admin_bridge", available: false, defaultEnabled: false }),
        expect.objectContaining({ featureKey: "chat_learning", available: true, defaultEnabled: true }),
        expect.objectContaining({ featureKey: "tournament_reminder", available: false, defaultEnabled: false }),
        expect.objectContaining({ featureKey: "tournament_write", available: false, defaultEnabled: false }),
      ]),
    );
  });

  it("uses safe defaults and resolves the newest duplicate row", () => {
    const resolved = resolveHermesFeatureState(HERMES_AGENT_ID, [
      { featureKey: "welcomer", enabled: true, updatedAt: 10 },
      { featureKey: "welcomer", enabled: false, updatedAt: 20 },
    ]);
    expect(resolved.find((feature) => feature.featureKey === "welcomer")).toMatchObject({
      available: true,
      enabled: false,
    });
    expect(resolved.find((feature) => feature.featureKey === "daily_summary")).toMatchObject({
      available: true,
      enabled: true,
    });
    expect(resolved.find((feature) => feature.featureKey === "tournament_write")).toMatchObject({
      available: false,
      enabled: false,
    });
  });

  it("only exposes Admin Bridge after the worker reports that capability", () => {
    const beforeWorker = resolveHermesFeatureState(HERMES_AGENT_ID, []);
    expect(beforeWorker.find((feature) => feature.featureKey === "admin_bridge")).toMatchObject({
      available: false,
      enabled: false,
    });

    const afterWorker = resolveHermesFeatureState(HERMES_AGENT_ID, [], ["admin_bridge"]);
    expect(afterWorker.find((feature) => feature.featureKey === "admin_bridge")).toMatchObject({
      available: true,
      enabled: false,
    });
    expect(afterWorker.find((feature) => feature.featureKey === "tournament_write")).toMatchObject({
      available: false,
      enabled: false,
    });

    const tournamentWorker = resolveHermesFeatureState(
      HERMES_AGENT_ID,
      [],
      ["admin_bridge", "tournament_reminder"],
    );
    expect(tournamentWorker.find((feature) => feature.featureKey === "tournament_reminder"))
      .toMatchObject({ available: true, enabled: false });
    expect(tournamentWorker.find((feature) => feature.featureKey === "tournament_write"))
      .toMatchObject({ available: false, enabled: false });
  });
});

describe("Hermes Ops Convex contract", () => {
  it("returns unknown first-run state without a fake agent", async () => {
    const t = createTest();
    await seedAdmin(t);

    const snapshot = await t.query(anyApi.hermesOps.getOps, {
      adminToken: ADMIN_TOKEN,
      refreshKey: 0,
    });

    expect(snapshot.agent).toBeNull();
    expect(snapshot.runtimeHealth).toBe("unknown");
    expect(snapshot.webSystem).toMatchObject({
      status: "Operational",
      needsReviewCount: 0,
      eligibleForWebInvitation: 0,
      invitedToday: 0,
      waitingForWhatsAppVerification: 0,
      joinClaims: 0,
      invitationJob: { batchLimit: 10 },
    });
    expect(snapshot.features).toHaveLength(HERMES_FEATURE_REGISTRY.length);
    expect(
      snapshot.features.find((feature) => feature.featureKey === "tournament_write"),
    ).toMatchObject({
      available: false,
      enabled: false,
    });
  });

  it("returns a compact overview without analytics while retaining authorization", async () => {
    const t = createTest();
    await seedAdmin(t);
    const snapshot = await t.query(anyApi.hermesOps.getOps, {
      adminToken: ADMIN_TOKEN,
      summaryOnly: true,
    });
    expect(snapshot.agent).toBeNull();
    expect(snapshot.features).toHaveLength(HERMES_FEATURE_REGISTRY.length);
    expect(snapshot.events).toEqual([]);
    expect(snapshot.observability).toBeUndefined();
    expect(snapshot.webSystem).toBeUndefined();
  });

  it("rejects unauthorized reads and feature mutations", async () => {
    const t = createTest();
    await expect(
      t.query(anyApi.hermesOps.getOps, { adminToken: "not-an-admin", refreshKey: 0 }),
    ).rejects.toThrow();
    await expect(
      t.query(anyApi.hermesOps.getOps, { adminToken: "not-an-admin", summaryOnly: true }),
    ).rejects.toThrow();
    await expect(
      t.mutation(anyApi.hermesOps.setFeatureEnabled, {
        adminToken: "not-an-admin",
        agentId: HERMES_AGENT_ID,
        featureKey: "welcomer",
        enabled: false,
      }),
    ).rejects.toThrow();
  });

  it("allows an admin to update a supported flag and collapses duplicates", async () => {
    const t = createTest();
    await seedAdmin(t);
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: HERMES_AGENT_ID,
        featureKey: "welcomer",
        enabled: true,
        updatedAt: 10,
      });
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: HERMES_AGENT_ID,
        featureKey: "welcomer",
        enabled: false,
        updatedAt: 20,
      });
    });

    await t.mutation(anyApi.hermesOps.setFeatureEnabled, {
      adminToken: ADMIN_TOKEN,
      agentId: HERMES_AGENT_ID,
      featureKey: "welcomer",
      enabled: true,
    });

    const state = await t.query(anyApi.hermesOps.getOps, {
      adminToken: ADMIN_TOKEN,
      refreshKey: 0,
    });
    expect(state.features.find((feature) => feature.featureKey === "welcomer")).toMatchObject({
      enabled: true,
      available: true,
    });
    const count = await t.run(
      async (ctx) =>
        (
          await ctx.db
            .query("hermesFeatureFlags")
            .withIndex("by_agentId_featureKey", (q) =>
              q.eq("agentId", HERMES_AGENT_ID).eq("featureKey", "welcomer"),
            )
            .collect()
        ).length,
    );
    expect(count).toBe(1);
  });

  it("refuses unavailable future features", async () => {
    const t = createTest();
    await seedAdmin(t);
    await expect(
      t.mutation(anyApi.hermesOps.setFeatureEnabled, {
        adminToken: ADMIN_TOKEN,
        agentId: HERMES_AGENT_ID,
        featureKey: "tournament_write",
        enabled: true,
      }),
    ).rejects.toThrow();
  });

  it("rejects a wrong heartbeat secret and accepts a valid server-owned heartbeat", async () => {
    const t = createTest();
    const previous = process.env.HERMES_HEARTBEAT_SECRET;
    process.env.HERMES_HEARTBEAT_SECRET = "test-hermes-secret";
    try {
      const args = {
        agentId: HERMES_AGENT_ID,
        version: "test",
        environment: "test",
        capabilities: ["admin_bridge", "tournament_reminder"],
        whatsappConnected: true,
        queueDepth: 0,
        activityType: "collector_ready",
      };
      await expect(
        t.action(anyApi.hermesOps.heartbeat, { ...args, secret: "wrong" }),
      ).rejects.toThrow();
      const response = await t.action(anyApi.hermesOps.heartbeat, {
        ...args,
        secret: "test-hermes-secret",
      });
      expect(response).toMatchObject({ ok: true });
      expect(JSON.stringify(response)).not.toContain("test-hermes-secret");

      const snapshot = await t
        .withIdentity({ subject: "unused" })
        .query(anyApi.hermesOps.getOps, {
          adminToken: "not-an-admin",
          refreshKey: 0,
        })
        .catch(() => null);
      expect(snapshot).toBeNull();
      const row = await t.run(
        async (ctx) =>
          await ctx.db
            .query("hermesAgents")
            .withIndex("by_agentId", (q) => q.eq("agentId", HERMES_AGENT_ID))
            .collect(),
      );
      expect(row).toHaveLength(1);
      expect(row[0]).toMatchObject({
        whatsappConnected: true,
        version: "test",
        environment: "test",
        capabilities: ["admin_bridge", "tournament_reminder"],
      });
      expect(row[0]?.lastHeartbeatAt).toEqual(expect.any(Number));

      await seedAdmin(t);
      const state = await t.query(anyApi.hermesOps.getOps, {
        adminToken: ADMIN_TOKEN,
        refreshKey: 0,
      });
      expect(state.features.find((feature) => feature.featureKey === "admin_bridge")).toMatchObject({
        available: true,
        enabled: false,
      });
      await t.mutation(anyApi.hermesOps.setFeatureEnabled, {
        adminToken: ADMIN_TOKEN,
        agentId: HERMES_AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
      });
      const enabledState = await t.query(anyApi.hermesOps.getOps, {
        adminToken: ADMIN_TOKEN,
        refreshKey: 0,
      });
      expect(enabledState.features.find((feature) => feature.featureKey === "admin_bridge"))
        .toMatchObject({ available: true, enabled: true });
      await t.mutation(anyApi.hermesOps.setFeatureEnabled, {
        adminToken: ADMIN_TOKEN,
        agentId: HERMES_AGENT_ID,
        featureKey: "tournament_reminder",
        enabled: true,
      });
      const tournamentEnabledState = await t.query(anyApi.hermesOps.getOps, {
        adminToken: ADMIN_TOKEN,
        refreshKey: 0,
      });
      expect(tournamentEnabledState.features.find((feature) => feature.featureKey === "tournament_reminder"))
        .toMatchObject({ available: true, enabled: true });
      expect(tournamentEnabledState.features.find((feature) => feature.featureKey === "tournament_write"))
        .toMatchObject({ available: false, enabled: false });
    } finally {
      if (previous === undefined) delete process.env.HERMES_HEARTBEAT_SECRET;
      else process.env.HERMES_HEARTBEAT_SECRET = previous;
    }
  });
});
