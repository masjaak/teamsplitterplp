import { describe, expect, it, onTestFinished, vi } from "vitest";
import { actionGeneric, anyApi, internalMutationGeneric } from "convex/server";
import { v } from "convex/values";
import { MemoryStore } from "../../supabase/runtime/database";
import { buildRegistry } from "../../supabase/runtime/invoke";
import { runTick, type CronSpec } from "../../supabase/runtime/scheduler";

let actionRuns = 0;
const modules = {
  jobs: {
    bump: internalMutationGeneric({
      args: { n: v.optional(v.number()) },
      handler: async (ctx) => {
        await ctx.db.insert("auditLogs", { at: Date.now() });
      },
    }),
    boom: internalMutationGeneric({
      args: {},
      handler: async () => {
        throw new Error("boom");
      },
    }),
    send: actionGeneric({
      args: {},
      handler: async () => {
        actionRuns++;
      },
    }),
    chain: internalMutationGeneric({
      args: {},
      handler: async (ctx) => {
        await ctx.scheduler.runAfter(0, anyApi.jobs.bump as never, {});
      },
    }),
  },
};

function setup() {
  const store = new MemoryStore();
  const deps = {
    store,
    indexes: {},
    identity: null,
    transaction: <T>(fn: (s: MemoryStore) => Promise<T>) => fn(store),
  };
  return { store, deps, registry: buildRegistry(modules) };
}
const job = (
  name: string,
  scheduledTime: number,
  state: Record<string, unknown> = { kind: "pending" },
) => ({
  _id: `j${Math.random().toString(36).slice(2)}`,
  _creationTime: 1,
  name,
  args: [{}],
  scheduledTime,
  state,
});

describe("runtime scheduler tick", () => {
  it("runs due jobs once, leaves future jobs, and records success", async () => {
    const { store, deps, registry } = setup();
    store.load("_scheduled_functions", job("jobs:bump", 1_000));
    store.load("_scheduled_functions", job("jobs:bump", 10_000));
    await runTick(registry, deps, [], 5_000);
    await runTick(registry, deps, [], 5_000);
    expect(await store.scan("auditLogs")).toHaveLength(1);
    const states = (await store.scan("_scheduled_functions"))
      .map((j) => (j.state as { kind: string }).kind)
      .sort();
    expect(states).toEqual(["pending", "success"]);
  });

  it("retries failing mutations with backoff, then marks them failed with the error", async () => {
    const { store, deps, registry } = setup();
    store.load("_scheduled_functions", job("jobs:boom", 0));
    let now = 1_000;
    for (let i = 0; i < 6; i++) {
      await runTick(registry, deps, [], now);
      now += 60 * 60 * 1000;
    }
    const [done] = await store.scan("_scheduled_functions");
    expect(done.state).toMatchObject({ kind: "failed", error: "boom" });
    expect(done.attempts).toBe(3);
  });

  it("runs actions at most once and never re-runs an action whose lease expired", async () => {
    const { store, deps, registry } = setup();
    actionRuns = 0;
    store.load("_scheduled_functions", job("jobs:send", 0));
    store.load("_scheduled_functions", job("jobs:send", 0, { kind: "inProgress", leaseUntil: 10 }));
    await runTick(registry, deps, [], 1_000);
    await runTick(registry, deps, [], 2_000);
    expect(actionRuns).toBe(1);
    const kinds = (await store.scan("_scheduled_functions"))
      .map((j) => (j.state as { kind: string }).kind)
      .sort();
    expect(kinds).toEqual(["failed", "success"]);
  });

  it("returns an expired mutation lease to pending (its transaction never committed)", async () => {
    const { store, deps, registry } = setup();
    store.load("_scheduled_functions", job("jobs:bump", 0, { kind: "inProgress", leaseUntil: 10 }));
    await runTick(registry, deps, [], 1_000);
    expect(await store.scan("auditLogs")).toHaveLength(1);
  });

  it("enqueues due crons once per period and runs jobs they schedule", async () => {
    const { store, deps, registry } = setup();
    const crons: CronSpec[] = [
      { name: "every-15", path: "jobs:bump", schedule: { type: "interval", minutes: 15 } },
      { name: "noon", path: "jobs:chain", schedule: { type: "daily", hourUTC: 5, minuteUTC: 0 } },
    ];
    // Jobs scheduled inside a tick use the real clock (runAfter → Date.now()), as in
    // production where runTick also defaults to Date.now(); pin both to the simulated time.
    const tickAt = (at: number) => {
      vi.setSystemTime(at);
      return runTick(registry, deps, crons, at);
    };
    vi.useFakeTimers({ toFake: ["Date"] });
    onTestFinished(() => vi.useRealTimers());
    const t0 = Date.UTC(2026, 10, 27, 4, 0);
    await tickAt(t0);
    await tickAt(t0 + 60_000);
    expect(await store.scan("auditLogs")).toHaveLength(1); // interval ran once, noon not yet due
    await tickAt(Date.UTC(2026, 10, 27, 5, 1));
    await tickAt(Date.UTC(2026, 10, 27, 5, 2));
    // second interval run + noon chain's scheduled bump
    expect(await store.scan("auditLogs")).toHaveLength(3);
    await tickAt(Date.UTC(2026, 10, 27, 6, 0));
    const noonRuns = (await store.scan("_scheduled_functions")).filter(
      (j) => j.name === "jobs:chain",
    );
    expect(noonRuns).toHaveLength(1);
  });

  it("prunes finished jobs after seven days and reports enqueued crons", async () => {
    const { store, deps, registry } = setup();
    store.load("_scheduled_functions", {
      ...job("jobs:bump", 0, { kind: "success" }),
      completedTime: 0,
    });
    store.load("_scheduled_functions", {
      ...job("jobs:bump", 0, { kind: "failed" }),
      completedTime: 8 * 86_400_000,
    });
    const report = await runTick(
      registry,
      deps,
      [{ name: "c", path: "jobs:bump", schedule: { type: "interval", minutes: 1 } }],
      8 * 86_400_000 + 1,
    );
    expect(report.pruned).toBe(1);
    expect(report.enqueuedCrons).toBe(1);
  });

  it("reports a job claimed by a concurrent tick as skipped, not succeeded", async () => {
    const { store, deps, registry } = setup();
    store.load("_scheduled_functions", job("jobs:bump", 0));
    // Simulate another tick committing first: the job is no longer pending inside the transaction.
    const racing = {
      ...deps,
      transaction: async <T>(fn: (s: MemoryStore) => Promise<T>) => {
        const [j] = await store.scan("_scheduled_functions");
        if ((j.state as { kind: string }).kind === "pending")
          store.load("_scheduled_functions", { ...j, state: { kind: "success" } });
        return fn(store);
      },
    };
    const report = await runTick(registry, racing, [], 1_000);
    expect(report).toMatchObject({ succeeded: 0, skipped: 1 });
    expect(await store.scan("auditLogs")).toHaveLength(0);
  });
});
