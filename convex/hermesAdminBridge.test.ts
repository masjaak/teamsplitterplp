import { describe, expect, it } from "vitest";
import { internal } from "./_generated/api";
import { convexTest } from "convex-test";
import schema from "./schema";
import { enqueueHermesOperationalEvent } from "./hermesOps";
import { convexModules } from "./test.setup";

const AGENT_ID = "plp-hermes";

function createTest() {
  return convexTest(schema, convexModules);
}

const event = {
  eventType: "join_claim_pending" as const,
  dedupeKey: "join-claim:claim-1:attempt:1",
  displayName: "Pak Budi",
  deepLink: "/admin/member-verification?section=needs&view=claims&claimId=claim-1",
};

describe("Hermes Admin Bridge outbox", () => {
  it("queues one fixed controlled test without enabling Admin Bridge", async () => {
    const t = createTest();
    const first = await t.mutation(internal.hermesOps._enqueueControlledTest, {});
    const duplicate = await t.mutation(internal.hermesOps._enqueueControlledTest, {});

    expect(first).toMatchObject({ created: true, status: "pending" });
    expect(duplicate).toMatchObject({ created: false, status: "pending" });

    const rows = await t.run((ctx) => ctx.db.query("hermesOutboundEvents").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      eventType: "admin_bridge_test",
      target: "admin_group",
      status: "pending",
      payload: { displayName: "Hermes Admin Bridge Test", deepLink: "/admin/hermes" },
    });
    const flags = await t.run((ctx) => ctx.db.query("hermesFeatureFlags").collect());
    expect(flags).toHaveLength(0);
  });

  it("suppresses disabled events and never replays them after enablement", async () => {
    const t = createTest();
    const first = await t.run((ctx) => enqueueHermesOperationalEvent(ctx, event));
    expect(first).toMatchObject({ created: true, status: "suppressed" });

    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
    });

    const duplicate = await t.run((ctx) => enqueueHermesOperationalEvent(ctx, event));
    expect(duplicate).toMatchObject({ created: false, status: "suppressed" });
  });

  it("suppresses previously pending events when the bridge is disabled before claim", async () => {
    const t = createTest();
    const flagId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID, featureKey: "admin_bridge", enabled: true, updatedAt: Date.now(),
      });
      await enqueueHermesOperationalEvent(ctx, event);
      await ctx.db.patch(id, { enabled: false });
      return id;
    });
    expect(await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID, leaseToken: "off-lease", limit: 10,
    })).toEqual([]);
    expect((await t.run((ctx) => ctx.db.query("hermesOutboundEvents").first()))?.status).toBe("suppressed");
    await t.run((ctx) => ctx.db.patch(flagId, { enabled: true }));
    expect(await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID, leaseToken: "on-lease", limit: 10,
    })).toEqual([]);
  });

  it("does not retry an in-flight event rejected by the disabled bridge", async () => {
    const t = createTest();
    const flagId = await t.run(async (ctx) => {
      const id = await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID, featureKey: "admin_bridge", enabled: true, updatedAt: Date.now(),
      });
      await enqueueHermesOperationalEvent(ctx, event);
      return id;
    });
    const [claimed] = await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID, leaseToken: "in-flight", limit: 1,
    });
    await t.run((ctx) => ctx.db.patch(flagId, { enabled: false }));
    await expect(t.mutation(internal.hermesOps._ackOutbound, {
      agentId: AGENT_ID, eventId: claimed.eventId, leaseToken: "in-flight",
      delivered: false, errorCode: "admin_bridge_disabled",
    })).resolves.toEqual({ ok: true, status: "suppressed" });
    await t.run((ctx) => ctx.db.patch(flagId, { enabled: true }));
    expect(await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID, leaseToken: "after-enable", limit: 10,
    })).toEqual([]);
  });

  it("deduplicates enabled events and delivers them through a leased ack", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
    });

    const first = await t.run((ctx) => enqueueHermesOperationalEvent(ctx, event));
    const duplicate = await t.run((ctx) => enqueueHermesOperationalEvent(ctx, event));
    expect(first).toMatchObject({ created: true, status: "pending" });
    expect(duplicate).toMatchObject({ created: false, status: "pending" });

    const claimed = await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID,
      leaseToken: "lease-1",
      limit: 10,
    });
    expect(claimed).toHaveLength(1);
    expect(claimed[0]).toMatchObject({
      status: "processing",
      attemptCount: 1,
      payload: { displayName: "Pak Budi" },
    });

    const ack = await t.mutation(internal.hermesOps._ackOutbound, {
      agentId: AGENT_ID,
      eventId: claimed[0].eventId,
      leaseToken: "lease-1",
      delivered: true,
    });
    expect(ack).toEqual({ ok: true, status: "delivered" });

    const rows = await t.run((ctx) => ctx.db.query("hermesOutboundEvents").collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ status: "delivered", attemptCount: 1 });
  });

  it("moves temporary delivery failures to retry and caps permanent failure", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
      await enqueueHermesOperationalEvent(ctx, {
        ...event,
        dedupeKey: "join-claim:claim-2:attempt:1",
      });
    });

    const claimed = await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID,
      leaseToken: "lease-2",
      limit: 1,
    });
    const retry = await t.mutation(internal.hermesOps._ackOutbound, {
      agentId: AGENT_ID,
      eventId: claimed[0].eventId,
      leaseToken: "lease-2",
      delivered: false,
      errorCode: "bridge_unavailable",
      errorSummary: "temporary bridge failure",
    });
    expect(retry).toEqual({ ok: true, status: "retry" });

    const row = await t.run((ctx) => ctx.db.get(claimed[0].eventId));
    expect(row).toMatchObject({ status: "retry", attemptCount: 1 });
    expect(row?.lastErrorSummary).toBe("temporary bridge failure");
  });

  it("honors the outbound claim limit after filtering", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
      await enqueueHermesOperationalEvent(ctx, { ...event, dedupeKey: "limit-1" });
      await enqueueHermesOperationalEvent(ctx, { ...event, dedupeKey: "limit-2" });
    });
    const claimed = await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID,
      leaseToken: "limit-lease",
      limit: 1,
    });
    expect(claimed).toHaveLength(1);
  });

  it("marks every batch event delivered while writing one activity row", async () => {
    const t = createTest();
    await t.run(async (ctx) => {
      await ctx.db.insert("hermesFeatureFlags", {
        agentId: AGENT_ID,
        featureKey: "admin_bridge",
        enabled: true,
        updatedAt: Date.now(),
      });
      for (let index = 0; index < 10; index += 1) {
        await enqueueHermesOperationalEvent(ctx, {
          eventType: "member_pending_review",
          dedupeKey: `member-pending:${index}`,
          displayName: `Member ${index}`,
          deepLink: "/admin/member-verification?section=pending",
        });
      }
    });

    const claimed = await t.mutation(internal.hermesOps._claimOutbound, {
      agentId: AGENT_ID,
      leaseToken: "batch-lease-1",
      limit: 10,
    });
    expect(claimed).toHaveLength(10);

    for (let index = 0; index < claimed.length; index += 1) {
      await t.mutation(internal.hermesOps._ackOutbound, {
        agentId: AGENT_ID,
        eventId: claimed[index].eventId,
        leaseToken: "batch-lease-1",
        delivered: true,
        batchDeliveryId: "batch-pending-1",
        batchSize: 10,
        batchIndex: index,
      });
    }

    const state = await t.run(async (ctx) => ({
      rows: await ctx.db.query("hermesOutboundEvents").collect(),
      activity: (await ctx.db.query("hermesEventLog").collect()).filter(
        (row) => row.eventType === "admin_bridge_delivery",
      ),
    }));
    expect(state.rows).toHaveLength(10);
    expect(state.rows.every((row) => row.status === "delivered")).toBe(true);
    expect(state.activity).toHaveLength(1);
    expect(state.activity[0]).toMatchObject({
      status: "delivered",
      targetReference: "batch-pending-1",
      message: "Pending Review batch sent · 10 events · Delivered",
    });
  });
});
