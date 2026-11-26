// Executes the `_scheduled_functions` outbox and Convex crons with Convex semantics:
// mutations exactly once (job state commits with the mutation), actions at most once.
import { createDatabase, type Doc, type Store, type Value } from "./database.ts";
import { invoke, type Deps, type Registry } from "./invoke.ts";

export type CronSpec = {
  name: string;
  path: string;
  args?: Record<string, Value>;
  schedule:
    | { type: "interval"; seconds?: number; minutes?: number; hours?: number }
    | { type: "daily"; hourUTC: number; minuteUTC?: number };
};

const LEASE_MS = 5 * 60_000;
const MAX_ATTEMPTS = 3;
const BATCH = 20;
const RETENTION_MS = 7 * 86_400_000;
type JobState = { kind: string; leaseUntil?: number; error?: string };

const kindOf = (registry: Registry, path: string) => {
  const fn = registry.get(path);
  return fn?.isMutation ? "mutation" : fn?.isAction ? "action" : fn?.isQuery ? "query" : null;
};

/** Latest instant at or before `now` when the cron should have started. */
function periodStart(spec: CronSpec, now: number): number {
  if (spec.schedule.type === "daily") {
    const d = new Date(now);
    const today = Date.UTC(
      d.getUTCFullYear(),
      d.getUTCMonth(),
      d.getUTCDate(),
      spec.schedule.hourUTC,
      spec.schedule.minuteUTC ?? 0,
    );
    return today <= now ? today : today - 86_400_000;
  }
  const every =
    ((spec.schedule.seconds ?? 0) / 60 +
      (spec.schedule.minutes ?? 0) +
      (spec.schedule.hours ?? 0) * 60) *
    60_000;
  return Math.floor(now / every) * every;
}

async function enqueueDueCrons<S extends Store>(deps: Deps<S>, crons: CronSpec[], now: number) {
  let enqueued = 0;
  for (const spec of crons) {
    await deps.transaction(async (store) => {
      const db = createDatabase(store, deps.indexes, () => now);
      const record = (await store.scan("_cron_jobs", [])).find((r) => r.name === spec.name);
      const period = periodStart(spec, now);
      const lastRun = (record?.lastRunAt as number | undefined) ?? -Infinity;
      // Daily crons first run in their window; interval crons run as soon as the runtime starts.
      if (
        lastRun >= period ||
        (spec.schedule.type === "daily" && !record && period < now - 60 * 60_000)
      ) {
        if (!record)
          await db.insert("_cron_jobs", {
            name: spec.name,
            lastRunAt: lastRun === -Infinity ? period : lastRun,
          });
        return;
      }
      await db.insert("_scheduled_functions", {
        name: spec.path,
        args: [spec.args ?? {}],
        scheduledTime: now,
        state: { kind: "pending" },
        cron: spec.name,
      });
      if (record) await db.patch(record._id, { lastRunAt: now });
      else await db.insert("_cron_jobs", { name: spec.name, lastRunAt: now });
      enqueued++;
    });
  }
  return enqueued;
}

async function finish<S extends Store>(store: S, job: Doc, patch: Record<string, Value>) {
  await store.replace("_scheduled_functions", { ...job, ...patch } as Doc);
}

export async function runTick<S extends Store>(
  registry: Registry,
  deps: Deps<S>,
  crons: CronSpec[],
  now = Date.now(),
) {
  const report = {
    enqueuedCrons: 0,
    ran: 0,
    succeeded: 0,
    failed: 0,
    retried: 0,
    recovered: 0,
    pruned: 0,
    skipped: 0,
  };
  report.enqueuedCrons = await enqueueDueCrons(deps, crons, now);

  // Keep 7 days of finished jobs for observability; the outbox otherwise grows every minute.
  for (const job of await deps.store.scan("_scheduled_functions", [])) {
    const kind = (job.state as JobState).kind;
    if (
      (kind === "success" || kind === "failed") &&
      ((job.completedTime as number) ?? job._creationTime) < now - RETENTION_MS
    ) {
      await deps.transaction((store) => store.delete("_scheduled_functions", job._id));
      report.pruned++;
    }
  }

  // Recover expired leases: an uncommitted mutation is safe to retry; an action may have run, so fail it.
  for (const job of await deps.store.scan("_scheduled_functions", [])) {
    const state = job.state as JobState;
    if (state.kind !== "inProgress" || (state.leaseUntil ?? 0) > now) continue;
    report.recovered++;
    await deps.transaction((store) =>
      kindOf(registry, job.name as string) === "mutation"
        ? finish(store, job, { state: { kind: "pending" } })
        : finish(store, job, {
            state: { kind: "failed", error: "Lease expired; action not retried (at most once)." },
            completedTime: now,
          }),
    );
  }

  const due = (await deps.store.scan("_scheduled_functions", []))
    .filter((j) => (j.state as JobState).kind === "pending" && (j.scheduledTime as number) <= now)
    .sort((a, b) => (a.scheduledTime as number) - (b.scheduledTime as number))
    .slice(0, BATCH);

  for (const candidate of due) {
    const path = candidate.name as string;
    const kind = kindOf(registry, path);
    const args = ((candidate.args as Value[])?.[0] ?? {}) as Record<string, Value>;
    const attempts = ((candidate.attempts as number | undefined) ?? 0) + 1;
    report.ran++;
    if (!kind || kind === "query") {
      await deps.transaction((store) =>
        finish(store, candidate, {
          state: { kind: "failed", error: `Unknown function ${path}` },
          completedTime: now,
        }),
      );
      report.failed++;
      continue;
    }
    if (kind === "mutation") {
      try {
        const ran = await deps.transaction(async (store) => {
          const fresh = await store.get("_scheduled_functions", candidate._id);
          if ((fresh?.state as JobState | undefined)?.kind !== "pending") return false; // claimed elsewhere
          const bound = { ...deps, store, transaction: <T>(fn: (s: S) => Promise<T>) => fn(store) };
          await invoke(registry, bound, "mutation", path, args, true);
          await finish(store, fresh!, { state: { kind: "success" }, attempts, completedTime: now });
          return true;
        });
        if (ran) report.succeeded++;
        else report.skipped++;
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        const exhausted = attempts >= MAX_ATTEMPTS;
        await deps.transaction((store) =>
          finish(store, candidate, {
            attempts,
            state: exhausted
              ? { kind: "failed", error: message }
              : { kind: "pending", error: message },
            ...(exhausted ? { completedTime: now } : {}),
            scheduledTime: exhausted ? candidate.scheduledTime : now + 2 ** attempts * 60_000,
          }),
        );
        if (exhausted) report.failed++;
        else report.retried++;
      }
      continue;
    }
    // Action: claim with a lease first so a concurrent tick cannot run it too.
    const claimed = await deps.transaction(async (store) => {
      const fresh = await store.get("_scheduled_functions", candidate._id);
      if ((fresh?.state as JobState | undefined)?.kind !== "pending") return null;
      await finish(store, fresh!, {
        attempts,
        state: { kind: "inProgress", leaseUntil: now + LEASE_MS },
      });
      return fresh;
    });
    if (!claimed) {
      report.skipped++;
      continue;
    }
    try {
      await invoke(registry, deps, "action", path, args, true);
      await deps.transaction((store) =>
        finish(store, claimed, { attempts, state: { kind: "success" }, completedTime: now }),
      );
      report.succeeded++;
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      await deps.transaction((store) =>
        finish(store, claimed, {
          attempts,
          state: { kind: "failed", error: message },
          completedTime: now,
        }),
      );
      report.failed++;
    }
  }
  return report;
}
