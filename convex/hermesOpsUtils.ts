import { ConvexError } from "convex/values";
import type { MutationCtx } from "./_generated/server";

export const HEARTBEAT_AUTH_ERROR = "Hermes heartbeat ditolak.";
const MAX_SHORT_VALUE = 160;
export const MAX_EVENT_MESSAGE = 240;
const MAX_CAPABILITIES = 20;
export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i += 1) mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return mismatch === 0;
}
export function shortValue(value: string | undefined, field: string): string | undefined {
  if (value === undefined) return undefined;
  const trimmed = value.trim();
  if (!trimmed || trimmed.length > MAX_SHORT_VALUE) {
    throw new ConvexError(`${field} Hermes tidak valid.`);
  }
  return trimmed;
}
export function requiredShortValue(value: string, field: string): string {
  const normalized = shortValue(value, field);
  if (normalized) return normalized;
  throw new ConvexError(`${field} Hermes wajib diisi.`);
}
export function normalizedCapabilities(value: string[] | undefined): string[] | undefined {
  if (value === undefined) return undefined;
  if (value.length > MAX_CAPABILITIES) {
    throw new ConvexError("Capabilities Hermes terlalu banyak.");
  }
  return [...new Set(value.map((capability) => requiredShortValue(capability, "capability")))];
}
export async function writeEvent(
  ctx: MutationCtx,
  event: {
    agentId: string;
    eventType: string;
    category: string;
    status: string;
    targetType?: string;
    targetReference?: string;
    message?: string;
    createdAt: number;
    processedAt?: number;
  },
) {
  await ctx.db.insert("hermesEventLog", {
    ...event,
    message: event.message?.slice(0, MAX_EVENT_MESSAGE),
  });
}
export function newestByUpdatedAt<T extends { updatedAt?: number }>(rows: T[]): T | undefined {
  return rows.sort((a, b) => (b.updatedAt ?? 0) - (a.updatedAt ?? 0))[0];
}
