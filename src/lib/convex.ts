// Singleton Convex React client.
//
// We lazy-create the client so that:
//  - Modules that import this file at SSR time / build time don't crash
//    when VITE_CONVEX_URL is absent.
//  - The Convex provider can render a clean error UI for users instead of
//    blowing up the whole React tree.
import { ConvexReactClient } from "convex/react";
import { ConvexHttpClient } from "convex/browser";
import { hasClerkSessionHint } from "./clerk-session-hint";
import { PlpRuntimeClient } from "./plp-runtime-client";

const SUPABASE_PROJECTS = new Set([
  "https://rlbyswuwtbhssbicgeao.supabase.co",
  "https://suvtgnqkjbafvaqcnpes.supabase.co",
]);
let _runtime: PlpRuntimeClient | null | undefined;

/** The Convex-compatible Supabase runtime client, when this build is bound to a PLP Supabase project. */
export function getRuntimeClient(): PlpRuntimeClient | null {
  if (_runtime !== undefined) return _runtime;
  const runtimeOverride = import.meta.env.VITE_PLP_RUNTIME_URL as string | undefined;
  if (runtimeOverride) {
    const supabaseRuntime = runtimeOverride.includes(".supabase.co/functions/v1/plp-runtime");
    const client = new PlpRuntimeClient(
      runtimeOverride,
      supabaseRuntime ? import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined : undefined,
    );
    if (typeof window !== "undefined") {
      if (hasClerkSessionHint(document.cookie)) client.holdReadsForAuth(3_000);
      window.setInterval(() => {
        if (document.visibilityState === "visible") client.invalidate();
      }, 30_000);
      window.addEventListener("online", () => client.invalidate());
    }
    return (_runtime = client);
  }
  const url = (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.replace(/\/$/, "");
  const key = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined;
  if (!url || !key || !SUPABASE_PROJECTS.has(url)) return (_runtime = null);
  const client = new PlpRuntimeClient(`${url}/functions/v1/plp-runtime`, key);
  if (typeof window !== "undefined") {
    let realtimeConnected = false;
    window.addEventListener("focus", () => client.invalidate());
    // Fallback when the realtime channel is unavailable.
    window.setInterval(() => {
      if (!realtimeConnected && document.visibilityState === "visible") client.invalidate();
    }, 30_000);
    void import("@supabase/supabase-js").then(({ createClient }) => {
      createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } })
        .channel("plp-runtime-table-versions")
        .on(
          "postgres_changes",
          { event: "*", schema: "public", table: "plp_runtime_table_versions_v1" },
          (change: { new?: { table_name?: string } }) => {
            const table = change.new?.table_name;
            if (table) client.invalidateTable(table);
            else client.invalidate();
          },
        )
        .subscribe((status) => {
          const connected = status === "SUBSCRIBED";
          if (connected && !realtimeConnected) client.invalidate();
          realtimeConnected = connected;
        });
    });
  }
  return (_runtime = client);
}

let _client: ConvexReactClient | null | undefined;
let _httpClient: ConvexHttpClient | null | undefined;

export function getConvexUrl(): string | undefined {
  return import.meta.env.VITE_CONVEX_URL as string | undefined;
}

/**
 * Lazily create or return the singleton Convex client.
 * Returns `null` when VITE_CONVEX_URL is not configured.
 */
export function getConvexClient(): ConvexReactClient | null {
  if (_client !== undefined) return _client;
  const runtime = getRuntimeClient();
  if (runtime) return (_client = runtime as unknown as ConvexReactClient);
  const url = getConvexUrl();
  if (!url) {
    _client = null;
    return null;
  }
  _client = new ConvexReactClient(url);
  return _client;
}

/**
 * Lazily create or return a plain HTTP Convex client.
 * Useful for fallback fetches when the realtime subscription path is
 * slow or stuck, because it bypasses the websocket layer entirely.
 */
export function getConvexHttpClient(): ConvexHttpClient | null {
  if (_httpClient !== undefined) return _httpClient;
  const runtime = getRuntimeClient();
  if (runtime) return (_httpClient = runtime as unknown as ConvexHttpClient);
  const url = getConvexUrl();
  if (!url) {
    _httpClient = null;
    return null;
  }
  _httpClient = new ConvexHttpClient(url);
  return _httpClient;
}

export const MISSING_CONVEX_URL_MESSAGE = "Missing Convex environment variable: VITE_CONVEX_URL";
