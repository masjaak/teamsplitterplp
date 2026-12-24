// Browser client for the plp-runtime Edge Function, shaped like ConvexReactClient so
// convex/react hooks (useQuery, useMutation, useAction, ConvexProviderWithClerk) work unchanged.
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";

type Result = { ok: true; value: unknown } | { ok: false; error: Error };
export type RuntimeStatus = "healthy" | "degraded" | "quota_blocked";
/** The request never produced an answer (network, timeout, 5xx, no token yet): retry, never "no data". */
class RuntimeConnectionError extends Error {}
type Watch = {
  key: string;
  name: string;
  args: unknown;
  listeners: Set<() => void>;
  result?: Result;
  inFlight?: Promise<void>;
  /** Invalidated while in flight: `true` = rerun; a set = rerun only if it read one of these tables. */
  stale?: true | Set<string>;
  /** Consecutive connection failures; drives the retry backoff and the degraded status. */
  failures: number;
  retryTimer?: ReturnType<typeof setTimeout>;
  /** Tables the last successful run read; undefined = unknown, refresh on any change. */
  tables?: string[];
};
type FetchToken = (options: { forceRefreshToken: boolean }) => Promise<string | null | undefined>;

export function resolveRuntimeEndpoint(endpoint: string, origin?: string) {
  return endpoint.startsWith("/") && origin ? new URL(endpoint, origin).toString() : endpoint;
}

const MAX_RETRY_DELAY_MS = 30_000;
const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/** Rejects after `ms`, so a promise that never settles cannot hold a screen forever. */
function withTimeout<T>(work: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout>;
  return Promise.race([
    work,
    new Promise<never>((_resolve, reject) => {
      timer = setTimeout(() => reject(new Error("Timed out.")), ms);
    }),
  ]).finally(() => clearTimeout(timer));
}

const readsAny = (tables: string[] | undefined, changed: Set<string>) =>
  !tables || changed.has("*") || tables.some((t) => t === "*" || changed.has(t));

const sameJson = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

const CONNECTED = {
  hasInflightRequests: false,
  isWebSocketConnected: true,
  timeOfOldestInflightRequest: null,
  hasEverConnected: true,
  connectionCount: 1,
  connectionRetries: 0,
  inflightMutations: 0,
  inflightActions: 0,
};

export class PlpRuntimeClient {
  private watches = new Map<string, Watch>();
  private fetchToken: FetchToken | null = null;
  private heldForAuth: ReturnType<typeof setTimeout> | null = null;
  private fetcher: typeof fetch;
  private retryDelayMs: number;
  private tableDelayMs: number;
  private queryTimeoutMs: number;
  private writeTimeoutMs: number;
  private changedTables = new Set<string>();
  private tableTimer: ReturnType<typeof setTimeout> | null = null;
  private quotaBlocked = false;
  private lastQuery: { name: string; args: unknown } | undefined;
  private status: RuntimeStatus = "healthy";
  private statusListeners = new Set<(status: RuntimeStatus) => void>();

  constructor(
    private endpoint: string,
    private publishableKey?: string,
    options: {
      fetcher?: typeof fetch;
      retryDelayMs?: number;
      tableDelayMs?: number;
      queryTimeoutMs?: number;
      writeTimeoutMs?: number;
    } = {},
  ) {
    this.endpoint = resolveRuntimeEndpoint(
      endpoint,
      typeof window === "undefined" ? undefined : window.location.origin,
    );
    this.fetcher = options.fetcher ?? ((...a) => fetch(...a));
    this.retryDelayMs = options.retryDelayMs ?? 400;
    this.tableDelayMs = options.tableDelayMs ?? 500;
    this.queryTimeoutMs = options.queryTimeoutMs ?? 15_000;
    // Longer than the function's own 30s limit: an aborted write may still have been committed.
    this.writeTimeoutMs = options.writeTimeoutMs ?? 35_000;
  }

  private backoff(attempt: number) {
    const base = Math.min(this.retryDelayMs * 2 ** attempt, MAX_RETRY_DELAY_MS);
    return base * (0.75 + Math.random() * 0.5);
  }

  /**
   * The bearer token, or null when signed out. While signed in a missing token is a connection
   * problem (ConvexProviderWithClerk maps a failed getToken() to null): sending the request anyway
   * would come back as "Unauthorized" and replace the page, and any open form, with an error card.
   */
  private async resolveToken(forceRefreshToken: boolean): Promise<string | null> {
    for (;;) {
      const fetchToken = this.fetchToken;
      if (!fetchToken) return null;
      const token = await withTimeout(
        Promise.resolve(fetchToken({ forceRefreshToken })),
        this.queryTimeoutMs,
      ).catch(() => null);
      if (this.fetchToken !== fetchToken) continue; // signed in, out or switched meanwhile
      if (token) return token;
      this.setRuntimeStatus("degraded");
      throw new RuntimeConnectionError("Sesi login belum tersambung. Coba lagi sebentar lagi, Pak.");
    }
  }

  private async call(
    kind: "query" | "mutation" | "action",
    name: string,
    args: unknown,
    meta?: { tables?: string[]; writtenTables?: string[] },
    forceRefreshToken = false,
  ): Promise<unknown> {
    if (kind === "query") this.lastQuery = { name, args: args ?? {} };
    if (this.quotaBlocked)
      throw new RuntimeConnectionError(
        "Service temporarily unavailable due to database quota limits.",
      );
    const token = await this.resolveToken(forceRefreshToken);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.publishableKey) headers.apikey = this.publishableKey;
    if (token) headers.Authorization = `Bearer ${token}`;
    const send = async () => {
      const abort = new AbortController();
      const timer = setTimeout(
        () => abort.abort(),
        kind === "query" ? this.queryTimeoutMs : this.writeTimeoutMs,
      );
      try {
        const response = await this.fetcher(this.endpoint, {
          method: "POST",
          headers,
          body: JSON.stringify({ kind, path: name, args: args ?? {} }),
          signal: abort.signal,
        });
        return { status: response.status, ok: response.ok, text: await response.text() };
      } catch {
        this.setRuntimeStatus("degraded");
        throw new RuntimeConnectionError("Koneksi ke server terputus. Coba lagi sebentar lagi, Pak.");
      } finally {
        clearTimeout(timer);
      }
    };
    let response = await send();
    // Cold Edge instances can hit the platform compute limit (546); queries are read-only, so retry them.
    for (
      let attempt = 1;
      kind === "query" && [502, 503, 546].includes(response.status) && attempt <= 2;
      attempt++
    ) {
      await sleep(this.retryDelayMs * attempt);
      response = await send();
    }
    if (response.status === 402) {
      this.quotaBlocked = true;
      this.setRuntimeStatus("quota_blocked");
      throw new RuntimeConnectionError(
        "Service temporarily unavailable due to database quota limits.",
      );
    }
    type Body = {
      status: string;
      value?: unknown;
      errorMessage?: string;
      errorData?: unknown;
      /** The token was refused before the function ran, so repeating the request is safe. */
      authError?: boolean;
      tables?: string[];
      writtenTables?: string[];
    };
    let body: Body;
    try {
      body = JSON.parse(response.text) as Body;
    } catch {
      body = { status: "error", errorMessage: "Server Error" };
    }
    // 400 = the server understood and refused the request; the same request can never succeed.
    if (response.status === 400) throw new Error(body.errorMessage ?? "Server Error");
    if (!response.ok) {
      this.setRuntimeStatus("degraded");
      throw new RuntimeConnectionError(
        /^Server sedang sibuk/.test(body.errorMessage ?? "")
          ? body.errorMessage
          : `Server sedang bermasalah (HTTP ${response.status}). Coba lagi sebentar lagi, Pak.`,
      );
    }
    this.settleStatus();
    if (body.authError && token && !forceRefreshToken)
      return this.call(kind, name, args, meta, true);
    if (body.status === "success") {
      if (meta) {
        meta.tables = body.tables;
        if (
          Array.isArray(body.writtenTables) &&
          body.writtenTables.every((table) => typeof table === "string")
        )
          meta.writtenTables = body.writtenTables;
      }
      return body.value ?? null;
    }
    if (body.errorData !== undefined) throw new ConvexError(body.errorData as never);
    throw new Error(body.errorMessage ?? "Server Error");
  }

  /** `changed` limits a mid-flight invalidation to reads of those tables; omit it to always rerun. */
  private refresh(watch: Watch, changed?: Set<string>): Promise<void> {
    clearTimeout(watch.retryTimer);
    if (watch.listeners.size === 0) {
      this.drop(watch);
      return Promise.resolve();
    }
    if (this.heldForAuth) return Promise.resolve();
    if (watch.inFlight) {
      if (!changed) watch.stale = true;
      else if (watch.stale !== true) watch.stale = new Set([...(watch.stale ?? []), ...changed]);
      return watch.inFlight;
    }
    const meta: { tables?: string[] } = {};
    watch.inFlight = this.call("query", watch.name, watch.args, meta)
      .then((value): Result => ({ ok: true, value }))
      .catch((error: Error): Result => ({ ok: false, error }))
      .then((result) => {
        watch.inFlight = undefined;
        const { stale } = watch;
        watch.stale = undefined;
        // Invalidated mid-flight (auth arrived, a write committed): that response is outdated.
        if (stale === true || (stale && readsAny(meta.tables, stale))) return this.refresh(watch);
        if (!result.ok && result.error instanceof RuntimeConnectionError) {
          this.scheduleRetry(watch);
          return;
        }
        watch.failures = 0;
        this.settleStatus();
        if (result.ok) watch.tables = meta.tables;
        // A transient server failure keeps the last good value: throwing would send the route to
        // its error boundary and wipe in-progress forms. Domain errors (ConvexError) still surface.
        const transient = !result.ok && !(result.error instanceof ConvexError);
        if (transient && watch.result?.ok) return;
        // Same data, same object: a new one would re-render every reader and re-seed open forms.
        if (result.ok && watch.result?.ok && sameJson(result.value, watch.result.value)) return;
        watch.result = result;
        for (const listener of [...watch.listeners]) listener();
      });
    return watch.inFlight;
  }

  /** Keep asking until the read succeeds or nobody needs it; the quota breaker waits for the user. */
  private scheduleRetry(watch: Watch) {
    if (this.quotaBlocked || watch.listeners.size === 0) return;
    watch.retryTimer = setTimeout(() => void this.refresh(watch), this.backoff(watch.failures++));
  }

  private drop(watch: Watch) {
    clearTimeout(watch.retryTimer);
    if (this.watches.get(watch.key) === watch) this.watches.delete(watch.key);
    if (watch.failures > 0) {
      watch.failures = 0;
      this.settleStatus();
    }
  }

  /** Refetch every watched query (after own writes, focus, periodic fallback). */
  invalidate() {
    for (const watch of this.watches.values()) void this.refresh(watch);
  }

  /** A realtime table change: refetch only watches that read it, once per burst. */
  invalidateTable(table: string) {
    this.changedTables.add(table);
    this.tableTimer ??= setTimeout(() => {
      const changed = this.changedTables;
      this.changedTables = new Set();
      this.tableTimer = null;
      for (const watch of this.watches.values()) {
        if (watch.inFlight || readsAny(watch.tables, changed)) void this.refresh(watch, changed);
      }
    }, this.tableDelayMs);
  }

  watchQuery(query: unknown, args: unknown = {}) {
    const name = getFunctionName(query as never);
    const key = `${name}:${JSON.stringify(args ?? {})}`;
    return {
      onUpdate: (callback: () => void) => {
        const existing = this.watches.get(key);
        const watch: Watch = existing ?? {
          key,
          name,
          args,
          listeners: new Set(),
          failures: 0,
        };
        watch.listeners.add(callback);
        if (!existing) {
          this.watches.set(key, watch);
          void this.refresh(watch);
        }
        return () => {
          watch.listeners.delete(callback);
          if (watch.listeners.size > 0) return;
          // A route change unmounts the old reader right before the new one mounts. Dropping a good
          // value in between would blank the next page to a loading screen for a full round trip.
          if (!watch.result?.ok) this.drop(watch);
          else
            setTimeout(() => {
              if (watch.listeners.size === 0) this.drop(watch);
            }, 0);
        };
      },
      localQueryResult: () => {
        const result = this.watches.get(key)?.result;
        if (!result) return undefined;
        if (!result.ok) throw result.error;
        return result.value;
      },
      localQueryLogs: () => undefined,
      journal: () => undefined,
    };
  }

  watchPaginatedQuery(): never {
    throw new Error("watchPaginatedQuery is not supported; use usePaginatedQuery");
  }

  query(query: unknown, args: unknown = {}) {
    return this.call("query", getFunctionName(query as never), args);
  }

  async mutation(mutation: unknown, args: unknown = {}) {
    const meta: { writtenTables?: string[] } = {};
    const value = await this.call("mutation", getFunctionName(mutation as never), args, meta);
    // In-flight reads may not yet know their dependencies; they decide when their response arrives.
    const changed = meta.writtenTables && new Set(meta.writtenTables);
    const affected = [...this.watches.values()].filter(
      (watch) => !changed || (changed.size > 0 && (watch.inFlight || readsAny(watch.tables, changed))),
    );
    // Convex resolves a mutation once its writes are visible to queries; callers navigate on that.
    await withTimeout(
      Promise.all(affected.map((watch) => this.refresh(watch, changed))),
      this.queryTimeoutMs,
    ).catch(() => {});
    return value;
  }

  async action(action: unknown, args: unknown = {}) {
    const value = await this.call("action", getFunctionName(action as never), args);
    this.invalidate();
    return value;
  }

  private clearWatchedResults() {
    for (const watch of this.watches.values()) {
      watch.result = undefined;
      for (const listener of [...watch.listeners]) listener();
    }
  }

  /**
   * For a returning member: wait for their sign-in instead of reading every query as a guest and
   * then again as them. Ends when auth is set or cleared, when the session turns out to be signed
   * out (`stopHoldingReads`), or after `ms`, so it can never block.
   */
  holdReadsForAuth(ms: number) {
    this.heldForAuth ??= setTimeout(() => this.stopHoldingReads(), ms);
  }

  stopHoldingReads() {
    if (!this.heldForAuth) return;
    this.releaseHeldReads();
    this.invalidate();
  }

  private releaseHeldReads() {
    if (this.heldForAuth) clearTimeout(this.heldForAuth);
    this.heldForAuth = null;
  }

  setAuth(fetchToken: FetchToken, onChange?: (isAuthenticated: boolean) => void) {
    this.fetchToken = fetchToken;
    this.releaseHeldReads();
    this.clearWatchedResults();
    this.invalidate();
    void this.confirmAuth(fetchToken, onChange);
  }

  /** Reports auth, and keeps trying for the token while this sign-in is current. */
  private async confirmAuth(fetchToken: FetchToken, onChange?: (isAuthenticated: boolean) => void) {
    for (let attempt = 0; this.fetchToken === fetchToken; attempt++) {
      const token = await withTimeout(
        Promise.resolve(fetchToken({ forceRefreshToken: false })),
        this.queryTimeoutMs,
      ).catch(() => null);
      if (this.fetchToken !== fetchToken) return;
      onChange?.(Boolean(token));
      if (token) {
        if (attempt > 0) this.invalidate();
        return;
      }
      await sleep(this.backoff(attempt));
    }
  }

  clearAuth() {
    this.fetchToken = null;
    this.releaseHeldReads();
    this.clearWatchedResults();
    this.invalidate();
  }

  connectionState() {
    return CONNECTED;
  }

  runtimeStatus() {
    return this.status;
  }

  subscribeToRuntimeStatus(listener: (status: RuntimeStatus) => void) {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => {
      this.statusListeners.delete(listener);
    };
  }

  async retryConnection() {
    if (this.quotaBlocked) {
      this.quotaBlocked = false;
      this.setRuntimeStatus("degraded");
    }
    const watches = [...this.watches.values()];
    if (watches.length > 0) {
      await Promise.all(watches.map((watch) => this.refresh(watch)));
    } else if (this.lastQuery) {
      try {
        await this.call("query", this.lastQuery.name, this.lastQuery.args);
      } catch {
        // The status banner reports whether the explicit probe recovered.
      }
    }
  }

  /** Healthy only when no watched read is still failing; one success elsewhere must not hide it. */
  private settleStatus() {
    if (this.quotaBlocked) return;
    const failing = [...this.watches.values()].some((watch) => watch.failures > 0);
    this.setRuntimeStatus(failing ? "degraded" : "healthy");
  }

  private setRuntimeStatus(status: RuntimeStatus) {
    if (this.status === status) return;
    this.status = status;
    for (const listener of [...this.statusListeners]) listener(status);
  }

  subscribeToConnectionState() {
    return () => {};
  }

  async close() {
    for (const watch of this.watches.values()) clearTimeout(watch.retryTimer);
    this.watches.clear();
  }
}
