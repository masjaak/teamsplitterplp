import { describe, expect, it, vi } from "vitest";
import { api, internal } from "./_generated/api";
import { convexTest } from "convex-test";
import schema from "./schema";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

const ADMIN_TOKEN = "hermes-observability-admin";

function createTest() {
  return convexTest(schema, convexModules);
}

const interaction = (id: string, input: Record<string, unknown> = {}) => ({
  interactionId: id,
  contactKey: "contact-hash-1",
  intent: "UNKNOWN",
  confidence: 0.2,
  normalizedPattern: "pola percakapan pak",
  responseStrategy: "clarification",
  humanHandoff: false,
  ...input,
});

describe("Hermes observability and supervised learning", () => {
  it("records outcomes, repeated questions, and aggregated inactive candidates", async () => {
    const t = createTest();
    const first = await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-1", {
        intent: "JOIN_PLP",
        confidence: 0.95,
        normalizedPattern: "mau join pak",
        resolved: undefined,
      }),
    );
    expect(first).toMatchObject({ created: true, candidate: false });

    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-2", {
        normalizedPattern: "makasih pak",
        outcomeSignal: "positive",
        recordCurrent: false,
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-3", {
        intent: "HOW_TO_JOIN",
        confidence: 0.95,
        normalizedPattern: "cara join pak",
        resolved: undefined,
      }),
    );
    const repeated = await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-4", {
        intent: "HOW_TO_JOIN",
        confidence: 0.95,
        normalizedPattern: "cara join lagi pak",
        resolved: undefined,
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-5", {
        normalizedPattern: "nunggu acc grup nih",
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-6", {
        normalizedPattern: "request join belum diapprove pak",
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-7", {
        normalizedPattern: "nunggu acc grup pak",
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-8", {
        normalizedPattern: "request join masih pending",
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("interaction-9", {
        normalizedPattern: "belum diacc grup pak",
      }),
    );

    expect(repeated).toMatchObject({ created: true, repeatedQuestion: true });
    const state = await t.run(async (ctx) => ({
      interactions: await ctx.db.query("hermesChatInteractions").collect(),
      patterns: await ctx.db.query("hermesLearningPatterns").collect(),
    }));
    expect(state.interactions.find((row) => row.interactionId === "interaction-1")).toMatchObject({
      resolved: true,
    });
    expect(state.interactions.find((row) => row.interactionId === "interaction-3")).toMatchObject({
      resolved: false,
      repeatedQuestion: true,
    });
    const pending = state.patterns.find((row) => row.suggestedIntent === "JOIN_REQUEST_PENDING");
    expect(pending).toMatchObject({ state: "CANDIDATE", occurrenceCount: 5 });
    expect(pending?.representativeExamples).toHaveLength(5);
  });

  it("requires admin approval and never activates an unsafe candidate", async () => {
    const t = createTest();
    for (let index = 1; index <= 5; index += 1) {
      await t.mutation(
        internal.hermesOps._recordInteraction,
        interaction(`candidate-${index}`, {
          normalizedPattern: "nunggu acc grup nih",
        }),
      );
    }
    for (let index = 1; index <= 5; index += 1) {
      await t.mutation(
        internal.hermesOps._recordInteraction,
        interaction(`unknown-${index}`, {
          normalizedPattern: "salam pak apa kabar",
        }),
      );
    }
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));

    const candidates = await t.run((ctx) => ctx.db.query("hermesLearningPatterns").collect());
    const pending = candidates.find((row) => row.suggestedIntent === "JOIN_REQUEST_PENDING");
    const unknown = candidates.find((row) => row.suggestedIntent === "UNKNOWN");
    expect(pending).toBeDefined();
    expect(unknown).toBeDefined();

    await expect(
      t.mutation(api.hermesOps.approveLearningPattern, {
        adminToken: "not-an-admin",
        patternId: pending!._id,
      }),
    ).rejects.toThrow();
    await t.mutation(api.hermesOps.approveLearningPattern, {
      adminToken: ADMIN_TOKEN,
      patternId: pending!._id,
    });
    await t.mutation(api.hermesOps.rejectLearningPattern, {
      adminToken: ADMIN_TOKEN,
      patternId: unknown!._id,
    });

    const state = await t.run(async (ctx) => ({
      active: await ctx.db.get(pending!._id),
      rejected: await ctx.db.get(unknown!._id),
      audit: (await ctx.db.query("hermesEventLog").collect()).filter(
        (row) => row.category === "learning",
      ),
    }));
    expect(state.active).toMatchObject({ state: "ACTIVE" });
    expect(state.rejected).toMatchObject({ state: "REJECTED" });
    expect(state.audit.map((row) => row.eventType)).toEqual([
      "learning_pattern_approved",
      "learning_pattern_rejected",
    ]);
  });

  it("returns empty-safe analytics and report metrics", async () => {
    const empty = createTest();
    await tExpectReport(empty, 0);

    const populated = createTest();
    await populated.mutation(
      internal.hermesOps._recordInteraction,
      interaction("report-1", {
        intent: "JOIN_PLP",
        confidence: 0.95,
        normalizedPattern: "mau join pak",
        resolved: true,
      }),
    );
    await populated.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    await populated.run(async (ctx) => {
      const createdAt = middayReportTimestamp();
      const interactionRow = await ctx.db
        .query("hermesChatInteractions")
        .withIndex("by_agentId_interactionId", (q) =>
          q.eq("agentId", "plp-hermes").eq("interactionId", "report-1"),
        )
        .first();
      if (interactionRow) {
        await ctx.db.patch(interactionRow._id, { createdAt, resolvedAt: createdAt });
      }
      const common = { agentId: "plp-hermes", category: "onboarding", createdAt };
      await ctx.db.insert("hermesEventLog", {
        ...common,
        eventType: "member.candidate_found",
        status: "warning",
        message: "2 kandidat ditemukan",
        metadata: JSON.stringify({ count: 2 }),
      });
      await ctx.db.insert("hermesEventLog", {
        ...common,
        eventType: "member.invite_sent",
        status: "success",
        message: "Undangan dikirim",
        metadata: JSON.stringify({ kind: "initial" }),
      });
      await ctx.db.insert("hermesEventLog", {
        ...common,
        eventType: "member.join_request_received",
        status: "warning",
        message: "Join request diterima",
      });
      await ctx.db.insert("hermesEventLog", {
        ...common,
        eventType: "member.join_held",
        status: "warning",
        message: "LID dan nomor WhatsApp tidak cocok",
        metadata: JSON.stringify({ decision: "PHONE_MISMATCH" }),
      });
      await ctx.db.insert("hermesEventLog", {
        ...common,
        eventType: "member.join_auto_approved",
        status: "success",
        message: "Join request disetujui",
      });
    });
    const report = await populated.query(internal.hermesOps._getOpsReport, {
      reportType: "midday",
    });
    expect(report.metrics.assistant.totalConversations).toBe(1);
    expect(report.metrics.assistant.adminDeflectionRate).toBe(100);
    expect(report.message).toContain("PAKLOGINPAKINTERN OPS");
    const snapshot = await populated.query(api.hermesOps.getOps, {
      adminToken: ADMIN_TOKEN,
      refreshKey: 0,
    });
    expect(snapshot.observability.periods.days30.assistant.totalConversations).toBe(1);
    expect(snapshot.observability.periods.days30.assistant.adminDeflectionRate).toBe(100);
    expect(snapshot.observability.periods.days30.operations).toMatchObject({
      onboarding: { candidatesFound: 2, invitationsSent: 1 },
      joinRequests: { received: 1, autoApproved: 1, held: 1 },
    });
    expect(snapshot.observability.periods.days30.operations.holdReasons).toContainEqual({
      reason: "phone mismatch",
      count: 1,
    });
  });

  it("keeps human takeovers out of bot resolution metrics and reconciles them", async () => {
    const t = createTest();
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("human-1", {
        contactKey: "human-contact",
        intent: "JOIN_PLP",
        confidence: 0.95,
        resolved: true,
        handledBy: "HUMAN",
        botReplySuppressed: true,
      }),
    );
    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("bot-1", {
        contactKey: "bot-contact",
        intent: "JOIN_PLP",
        confidence: 0.95,
        resolved: true,
        handledBy: "BOT",
      }),
    );

    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
    const snapshot = await t.query(api.hermesOps.getOps, {
      adminToken: ADMIN_TOKEN,
      refreshKey: 0,
    });
    expect(snapshot.observability.periods.days30.assistant).toMatchObject({
      totalConversations: 2,
      botHandled: 1,
      humanHandled: 1,
      automaticallyResolved: 1,
      resolutionRate: 50,
    });
    expect(
      snapshot.observability.periods.days30.assistant.intentMetrics.find(
        (metric) => metric.intent === "JOIN_PLP",
      ),
    ).toMatchObject({ botHandledCount: 1, humanHandledCount: 1, resolutionRate: 100 });

    await t.mutation(
      internal.hermesOps._recordInteraction,
      interaction("reconcile-1", {
        contactKey: "reconcile-contact",
        intent: "JOIN_PLP",
        confidence: 0.95,
        resolved: false,
        handledBy: "BOT",
      }),
    );
    const reconciled = await t.mutation(internal.hermesOps._reconcileHumanReply, {
      contactKey: "reconcile-contact",
      handledAt: Date.now() + 1,
    });
    expect(reconciled).toMatchObject({ updated: true, interactionId: "reconcile-1" });
    const row = await t.run(async (ctx) =>
      (await ctx.db.query("hermesChatInteractions").collect()).find(
        (item) => item.interactionId === "reconcile-1",
      ),
    );
    expect(row).toMatchObject({
      handledBy: "HUMAN",
      botReplySuppressed: true,
      outcomeSource: "human_reply",
    });
  });

  // Regression 2026-12-24: live windows ended at an exclusive `now`, so a conversation recorded in
  // the same millisecond as the read was missing and the tests above failed at random.
  it("counts a conversation recorded in the same millisecond as the read", async () => {
    vi.useFakeTimers({ toFake: ["Date"], now: new Date("2026-12-24T05:00:00Z") });
    try {
      const t = createTest();
      await t.mutation(
        internal.hermesOps._recordInteraction,
        interaction("same-ms", { contactKey: "same-ms", intent: "JOIN_PLP", handledBy: "BOT" }),
      );
      await t.run((ctx) => createTestSuperadmin(ctx, ADMIN_TOKEN));
      const { observability } = await t.query(api.hermesOps.getOps, {
        adminToken: ADMIN_TOKEN,
        refreshKey: 0,
      });
      for (const period of ["today", "days7", "days30"] as const)
        expect(observability.periods[period].assistant.totalConversations, period).toBe(1);
    } finally {
      vi.useRealTimers();
    }
  });
});

async function tExpectReport(t: ReturnType<typeof createTest>, expected: number) {
  const report = await t.query(internal.hermesOps._getOpsReport, { reportType: "midday" });
  expect(report.metrics.assistant.totalConversations).toBe(expected);
  expect(report.metrics.operations.totalEvents).toBe(0);
}

function middayReportTimestamp(now = Date.now()) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(now);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  const todayStart = Date.UTC(get("year"), get("month") - 1, get("day")) - 7 * 60 * 60 * 1000;
  return Math.max(todayStart, Math.min(now - 1, todayStart + 60 * 60 * 1000));
}
