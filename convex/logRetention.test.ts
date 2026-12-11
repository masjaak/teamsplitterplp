import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { LOG_RETENTION_BATCH_SIZE, LOG_RETENTION_MS } from "./logRetention";
import schema from "./schema";
import { convexModules } from "./test.setup";

const DAY = 24 * 60 * 60 * 1000;

function createTest() {
  return convexTest(schema, convexModules);
}

function hermesEvent(createdAt: number, dedupeKey?: string) {
  return {
    agentId: "plp-hermes",
    eventType: dedupeKey ? "member.join_confirmed" : "whatsapp_connected",
    category: dedupeKey ? "onboarding" : "runtime",
    status: "success",
    dedupeKey,
    createdAt,
  };
}

describe("log retention", () => {
  it("deletes only expired analytics rows and expired unkeyed Hermes rows", async () => {
    const t = createTest();
    const now = Date.now();
    const old = now - LOG_RETENTION_MS - DAY;
    const fresh = now - LOG_RETENTION_MS + DAY;
    const ids = await t.run(async (ctx) => ({
      oldAnalytics: await ctx.db.insert("analyticsEvents", { eventType: "landing_view", path: "/", createdAt: old }),
      freshAnalytics: await ctx.db.insert("analyticsEvents", { eventType: "landing_view", path: "/", createdAt: fresh }),
      oldHermes: await ctx.db.insert("hermesEventLog", hermesEvent(old)),
      freshHermes: await ctx.db.insert("hermesEventLog", hermesEvent(fresh)),
      // Keyed rows are idempotency records: deleting them could repeat a member action.
      oldKeyed: await ctx.db.insert("hermesEventLog", hermesEvent(old, "join-confirmed:g@g.us:1")),
    }));

    const result = await t.mutation(anyApi.logRetention.purgeOldLogs, {});

    const after = await t.run(async (ctx) => ({
      oldAnalytics: await ctx.db.get(ids.oldAnalytics),
      freshAnalytics: await ctx.db.get(ids.freshAnalytics),
      oldHermes: await ctx.db.get(ids.oldHermes),
      freshHermes: await ctx.db.get(ids.freshHermes),
      oldKeyed: await ctx.db.get(ids.oldKeyed),
    }));
    expect(after.oldAnalytics).toBeNull();
    expect(after.oldHermes).toBeNull();
    expect(after.freshAnalytics).not.toBeNull();
    expect(after.freshHermes).not.toBeNull();
    expect(after.oldKeyed).not.toBeNull();
    expect(result).toEqual({ deletedAnalyticsEvents: 1, deletedHermesEvents: 1, scheduledNextBatch: false });
  });

  it("deletes in bounded batches and schedules the next batch while work remains", async () => {
    const t = createTest();
    const old = Date.now() - LOG_RETENTION_MS - DAY;
    await t.run(async (ctx) => {
      for (let i = 0; i < LOG_RETENTION_BATCH_SIZE + 3; i++)
        await ctx.db.insert("analyticsEvents", { eventType: "app_open", path: "/", createdAt: old });
    });

    const first = await t.mutation(anyApi.logRetention.purgeOldLogs, {});
    expect(first).toMatchObject({ deletedAnalyticsEvents: LOG_RETENTION_BATCH_SIZE, scheduledNextBatch: true });
    const second = await t.mutation(anyApi.logRetention.purgeOldLogs, {});
    expect(second).toMatchObject({ deletedAnalyticsEvents: 3, scheduledNextBatch: false });
    expect(await t.run((ctx) => ctx.db.query("analyticsEvents").collect())).toHaveLength(0);
  });

  it("is internal-only and registered as a daily cron", () => {
    // internalMutation cannot be called by browsers; only the secret-protected scheduler runs crons.
    expect(readFileSync("convex/logRetention.ts", "utf8")).toContain("export const purgeOldLogs = internalMutation(");
    expect(readFileSync("convex/crons.ts", "utf8")).toMatch(
      /crons\.daily\(\s*"purge-old-logs"[\s\S]*?internal\.logRetention\.purgeOldLogs/,
    );
  });
});
