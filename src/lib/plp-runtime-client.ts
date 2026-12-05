// Browser client for the plp-runtime Edge Function, shaped like ConvexReactClient so
// convex/react hooks (useQuery, useMutation, useAction, ConvexProviderWithClerk) work unchanged.
import { getFunctionName } from "convex/server";
import { ConvexError } from "convex/values";

type Result = { ok: true; value: unknown } | { ok: false; error: Error };
type Watch = {
  name: string;
  args: unknown;
  listeners: Set<() => void>;
  result?: Result;
  inFlight?: Promise<void>;
  stale?: boolean;
  /** Tables the last successful run read; undefined = unknown, refresh on any change. */
  tables?: string[];
};
type FetchToken = (options: { forceRefreshToken: boolean }) => Promise<string | null | undefined>;

export function resolveRuntimeEndpoint(endpoint: string, origin?: string) {
  return endpoint.startsWith("/") && origin ? new URL(endpoint, origin).toString() : endpoint;
}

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
  private fetcher: typeof fetch;
  private retryDelayMs: number;
  private tableDelayMs: number;
  private changedTables = new Set<string>();
  private tableTimer: ReturnType<typeof setTimeout> | null = null;
  private quotaBlockedUntil = 0;
  private quotaProbeInFlight = false;

  constructor(
    private endpoint: string,
    private publishableKey?: string,
    options: { fetcher?: typeof fetch; retryDelayMs?: number; tableDelayMs?: number } = {},
  ) {
    this.endpoint = resolveRuntimeEndpoint(
      endpoint,
      typeof window === "undefined" ? undefined : window.location.origin,
    );
    this.fetcher = options.fetcher ?? ((...a) => fetch(...a));
    this.retryDelayMs = options.retryDelayMs ?? 400;
    this.tableDelayMs = options.tableDelayMs ?? 500;
  }

  private async call(
    kind: "query" | "mutation" | "action",
    name: string,
    args: unknown,
    meta?: { tables?: string[]; writtenTables?: string[] },
  ): Promise<unknown> {
    const probing = this.quotaBlockedUntil > 0 && Date.now() >= this.quotaBlockedUntil && kind === "query";
    if (this.quotaBlockedUntil > 0 && (!probing || this.quotaProbeInFlight)) {
      throw new ConvexError("Service temporarily unavailable: Supabase egress quota exceeded.");
    }
    if (probing) this.quotaProbeInFlight = true;
    try {
    const token = this.fetchToken
      ? await this.fetchToken({ forceRefreshToken: false }).catch(() => null)
      : null;
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (this.publishableKey) headers.apikey = this.publishableKey;
    if (token) headers.Authorization = `Bearer ${token}`;
    const send = () =>
      this.fetcher(this.endpoint, {
        method: "POST",
        headers,
        body: JSON.stringify({ kind, path: name, args: args ?? {} }),
      });
    let response = await send();
    if (response.status === 402) {
      this.quotaBlockedUntil = Date.now() + 60_000;
      throw new ConvexError("Service temporarily unavailable: Supabase egress quota exceeded.");
    }
    // Cold Edge instances can hit the platform compute limit (546); queries are read-only, so retry them.
    for (
      let attempt = 1;
      kind === "query" && [502, 503, 546].includes(response.status) && attempt <= 2;
      attempt++
    ) {
      await new Promise((resolve) => setTimeout(resolve, this.retryDelayMs * attempt));
      response = await send();
    }
    const body = (await response
      .json()
      .catch(() => ({ status: "error", errorMessage: "Server Error" }))) as {
      status: string;
      value?: unknown;
      errorMessage?: string;
      errorData?: unknown;
      tables?: string[];
      writtenTables?: string[];
    };
    if (body.status === "success") {
      if (probing) {
        this.quotaBlockedUntil = 0;
        queueMicrotask(() => this.invalidate());
      }
      if (meta) {
        meta.tables = body.tables;
        if (Array.isArray(body.writtenTables) && body.writtenTables.every((table) => typeof table === "string"))
          meta.writtenTables = body.writtenTables;
      }
      return body.value ?? null;
    }
    if (body.errorData !== undefined) throw new ConvexError(body.errorData as never);
    throw new Error(body.errorMessage ?? "Server Error");
    } catch (error) {
      if (probing && this.quotaBlockedUntil > 0) this.quotaBlockedUntil = Date.now() + 60_000;
      throw error;
    } finally {
      if (probing) this.quotaProbeInFlight = false;
    }
  }

  private refresh(watch: Watch): Promise<void> {
    // Invalidated mid-flight (auth arrived, a write committed): that response is outdated, run again.
    if (watch.inFlight) {
      watch.stale = true;
      return watch.inFlight;
    }
    const meta: { tables?: string[] } = {};
    watch.inFlight = this.call("query", watch.name, watch.args, meta)
      .then((value): Result => {
        watch.tables = meta.tables;
        return { ok: true, value };
      })
      .catch((error: Error): Result => ({ ok: false, error }))
      .then((result) => {
        watch.inFlight = undefined;
        if (watch.stale) {
          watch.stale = false;
          return this.refresh(watch);
        }
        // A transient server failure keeps the last good value: throwing would send the route to
        // its error boundary and wipe in-progress forms. Domain errors (ConvexError) still surface.
        const transient = !result.ok && !(result.error instanceof ConvexError);
        if (transient && watch.result?.ok) return;
        watch.result = result;
        for (const listener of [...watch.listeners]) listener();
      });
    return watch.inFlight;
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
        if (changed.has("*") || watch.inFlight || !watch.tables || watch.tables.some((t) => t === "*" || changed.has(t)))
          void this.refresh(watch);
      }
    }, this.tableDelayMs);
  }

  watchQuery(query: unknown, args: unknown = {}) {
    const name = getFunctionName(query as never);
    const key = `${name}:${JSON.stringify(args ?? {})}`;
    return {
      onUpdate: (callback: () => void) => {
        let watch = this.watches.get(key);
        if (!watch) {
          watch = { name, args, listeners: new Set() };
          this.watches.set(key, watch);
          void this.refresh(watch);
        }
        watch.listeners.add(callback);
        return () => {
          watch!.listeners.delete(callback);
          if (watch!.listeners.size === 0) this.watches.delete(key);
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
    if (meta.writtenTables === undefined || meta.writtenTables.includes("*")) this.invalidate();
    else if (meta.writtenTables.length > 0) {
      const changed = new Set(meta.writtenTables);
      for (const watch of this.watches.values()) {
        // In-flight reads may not yet know their dependencies. Fail open on unknown metadata.
        if (watch.inFlight || !watch.tables || watch.tables.some((t) => t === "*" || changed.has(t)))
          void this.refresh(watch);
      }
    }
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

  setAuth(fetchToken: FetchToken, onChange?: (isAuthenticated: boolean) => void) {
    this.fetchToken = fetchToken;
    this.clearWatchedResults();
    this.invalidate();
    void fetchToken({ forceRefreshToken: false })
      .catch(() => null)
      .then((token) => {
        onChange?.(Boolean(token));
      });
  }

  clearAuth() {
    this.fetchToken = null;
    this.clearWatchedResults();
    this.invalidate();
  }

  connectionState() {
    return CONNECTED;
  }

  subscribeToConnectionState() {
    return () => {};
  }

  async close() {
    this.watches.clear();
  }
}
