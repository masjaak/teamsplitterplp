// Singleton Convex React client.
//
// We lazy-create the client so that:
//  - Modules that import this file at SSR time / build time don't crash
//    when VITE_CONVEX_URL is absent.
//  - The Convex provider can render a clean error UI for users instead of
//    blowing up the whole React tree.
import { ConvexReactClient } from "convex/react";
import { ConvexHttpClient } from "convex/browser";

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
  const url = getConvexUrl();
  if (!url) {
    _httpClient = null;
    return null;
  }
  _httpClient = new ConvexHttpClient(url);
  return _httpClient;
}

export const MISSING_CONVEX_URL_MESSAGE =
  "Missing Convex environment variable: VITE_CONVEX_URL";
