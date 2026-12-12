import type { Kind } from "./invoke.ts";
import type { Value } from "./database.ts";

/** Native body `{kind, path, args}` or Convex HTTP API `/api/<kind>` with `{path, args: [args]}`. */
export function parseRuntimeRequest(
  pathname: string,
  body: { kind?: unknown; path?: unknown; args?: unknown },
): { kind: Kind; path: string; args: Record<string, Value> } | null {
  const api = /\/api\/([a-z]+)$/.exec(pathname)?.[1];
  const kind = api ?? body.kind;
  if (kind !== "query" && kind !== "mutation" && kind !== "action") return null;
  if (typeof body.path !== "string") return null;
  const args = Array.isArray(body.args) ? (body.args[0] ?? {}) : (body.args ?? {});
  if (typeof args !== "object" || args === null || Array.isArray(args)) return null;
  return { kind, path: body.path, args: args as Record<string, Value> };
}

const TRANSIENT_DB_FAILURE =
  /remaining connection slots|too many clients|could not serialize|CONNECT_TIMEOUT|Connection terminated|ECONNRESET|max client connections/i;

/** Client-visible text for an unexpected runtime error; PROD hides internals behind the correlation id. */
export function publicErrorMessage(message: string, correlationId: string, production: boolean) {
  if (/not found|ArgumentValidationError/.test(message) || !production) return message;
  if (TRANSIENT_DB_FAILURE.test(message))
    return `Server sedang sibuk. Silakan coba lagi sebentar lagi. (Kode: ${correlationId.slice(0, 8)})`;
  return `Server Error [${correlationId}]`;
}

const SLOW_MS = 300;
const LARGE_LOAD_ROWS = 2000;

/** One log line for a slow or table-loading request: names and counts only, never args or payloads. */
export function slowRequestLog(
  path: string,
  kind: string,
  correlationId: string,
  ms: number,
  stats: { calls: number; rows: number; ms: number; loadedRows: number; bytes?: number },
) {
  if (ms < SLOW_MS && stats.loadedRows < LARGE_LOAD_ROWS) return null;
  return {
    slow: path,
    kind,
    correlationId,
    ms: Math.round(ms),
    calls: stats.calls,
    rows: stats.rows,
    dbMs: Math.round(stats.ms),
    loadedRows: stats.loadedRows,
    ...(stats.bytes !== undefined ? { bytes: stats.bytes } : {}),
  };
}

/** Only the identity-independent, aggregate-only public map is cacheable.
 * Keep the result and dependency metadata together; never cache private queries.
 * Per-isolate TTL bounds staleness and single-flight prevents concurrent full scans.
 */
export function createPublicMapCache<T>(ttlMs = 60_000, now = Date.now) {
  let cached: { value: T; expiresAt: number } | undefined;
  let pending: Promise<T> | undefined;
  return async (kind: string, path: string, args: Record<string, unknown>, load: () => Promise<T>): Promise<T> => {
    if (kind !== "query" || path !== "memberDirectory:getLiveMemberDistribution" || Object.keys(args).length !== 0) {
      return load();
    }
    if (cached && cached.expiresAt > now()) return cached.value;
    if (pending) return pending;
    pending = Promise.resolve().then(load).then((value) => {
      cached = { value, expiresAt: now() + ttlMs };
      return value;
    }).finally(() => { pending = undefined; });
    return pending;
  };
}

/** Identity- and clock-independent reads that are polled (Hermes) or run on every landing visit. */
export const VERSIONED_QUERY_PATHS = new Set([
  "hermesTournamentOps:_getState",
  "hermesOnboarding:_exportMemberCache",
  "publicReviews:listApproved",
  "publicContent:publicTournamentList",
]);

// Stored outside plp_runtime.documents, so the documents fingerprint cannot see their writes.
const UNFINGERPRINTED_TABLES = new Set(["*", "admins", "adminAccess", "adminSessions"]);

/** Reuses an identity-independent read while its source tables are unchanged.
 * The fingerprint is taken before each reload, so a write that races a read
 * causes one extra reload, never a stale hit. Per-instance memory only.
 */
export function createVersionedQueryCache<S extends { tablesRead?: Set<string> }>(
  paths: Set<string>,
  // Runs on the request's store: inside a read transaction the pool has no free connection.
  fingerprint: (tables: string[], store: S) => Promise<string>,
  regional?: { get(key: string): Promise<unknown>; set(key: string, value: unknown): Promise<void> },
) {
  type Entry = { tables: string[]; version?: string; value: unknown };
  const entries = new Map<string, Entry>();
  return async (
    path: string,
    args: Record<string, unknown>,
    store: S,
    load: () => Promise<unknown>,
  ): Promise<unknown> => {
    if (!paths.has(path) || !store.tablesRead) return load();
    const key = `${path}:${JSON.stringify(args)}`;
    // A cold instance starts from the regional copy; it is trusted only if the version still matches.
    const entry = entries.get(key) ?? ((await regional?.get(`query:${key}`)) as Entry | undefined);
    const before = entry ? await fingerprint(entry.tables, store) : undefined;
    if (entry?.version !== undefined && before === entry.version) {
      entries.set(key, entry);
      for (const table of entry.tables) store.tablesRead.add(table);
      return entry.value;
    }

    const outer = store.tablesRead;
    const inner = new Set<string>();
    store.tablesRead = inner;
    let value: unknown;
    try {
      value = await load();
    } finally {
      store.tablesRead = outer;
      for (const table of inner) outer.add(table);
    }
    const tables = [...inner].sort();
    if (tables.length === 0 || tables.some((table) => UNFINGERPRINTED_TABLES.has(table))) {
      entries.delete(key);
      return value;
    }
    // A version is only trusted when it was taken before a read of the same tables.
    const sameTables = entry !== undefined && entry.tables.join() === tables.join();
    const next: Entry = { tables, version: sameTables ? before : undefined, value };
    entries.set(key, next);
    if (next.version !== undefined) await regional?.set(`query:${key}`, next);
    return value;
  };
}

/** These registered public queries read only deployment configuration. */
export function isDatabaseFreeQuery(kind: Kind, path: string): boolean {
  return kind === "query" && (path === "push:getVapidConfig" || path === "push:getVapidPublicKey");
}
