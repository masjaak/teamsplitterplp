import { ConvexError } from "convex/values";
import { ADMIN_CAPABILITIES } from "./admin_auth";

// Convex actions expose Web Crypto, but this module intentionally declares only
// the narrow surface used by the credential helpers.
declare const crypto: {
  getRandomValues(buf: Uint8Array): Uint8Array;
  subtle: {
    digest(algorithm: string, data: Uint8Array): Promise<ArrayBuffer>;
    importKey(
      format: string,
      keyData: Uint8Array,
      algorithm: { name: string },
      extractable: boolean,
      usages: string[],
    ): Promise<unknown>;
    deriveBits(
      algorithm: { name: string; salt: Uint8Array; iterations: number; hash: string },
      key: unknown,
      length: number,
    ): Promise<ArrayBuffer>;
  };
};
declare class TextEncoder {
  encode(input: string): Uint8Array;
}

export const SESSION_TTL_MS = 12 * 60 * 60 * 1000;
export const TOKEN_BYTES = 32;
export const INVITE_TTL_DAYS = [1, 3, 7] as const;
const INVITE_CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const INVITE_CODE_GROUP_LENGTH = 4;
const INVITE_CODE_GROUPS = 4;
export const GENERIC_INVITE_ERROR = "PIN undangan tidak valid atau sudah tidak berlaku.";
export const PBKDF2_ITERATIONS = 600_000;

export function constantTimeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    mismatch |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return mismatch === 0;
}

export function randomToken(byteLen: number): string {
  const bytes = new Uint8Array(byteLen);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function normalizeInviteCode(code: string): string {
  return code.trim().toUpperCase().replace(/\s+/g, "");
}

function bytesToHex(bytes: Uint8Array): string {
  return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export async function hashInviteCode(code: string): Promise<string> {
  return bytesToHex(
    new Uint8Array(
      await crypto.subtle.digest("SHA-256", new TextEncoder().encode(normalizeInviteCode(code))),
    ),
  );
}

export function generateInviteCode(): string {
  const bytes = new Uint8Array(INVITE_CODE_GROUP_LENGTH * INVITE_CODE_GROUPS);
  crypto.getRandomValues(bytes);
  const chars = Array.from(
    bytes,
    (byte) => INVITE_CODE_ALPHABET[byte % INVITE_CODE_ALPHABET.length],
  );
  const groups = [];
  for (let i = 0; i < chars.length; i += INVITE_CODE_GROUP_LENGTH) {
    groups.push(chars.slice(i, i + INVITE_CODE_GROUP_LENGTH).join(""));
  }
  return `PLP-${groups.join("-")}`;
}

export function normalizePermissions(requested: string[]): string[] {
  const permissions = [...new Set(requested)];
  if (
    permissions.some(
      (permission) =>
        permission === "admin_management" ||
        !ADMIN_CAPABILITIES.some((capability) => capability.id === permission),
    )
  ) {
    throw new ConvexError("Capability tidak valid.");
  }
  return permissions;
}

export function inviteTtlDays(value: number | undefined): number {
  const days = value ?? 7;
  if (!INVITE_TTL_DAYS.includes(days as (typeof INVITE_TTL_DAYS)[number])) {
    throw new ConvexError("Masa berlaku PIN undangan tidak valid.");
  }
  return days;
}

function hexToBytes(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.substring(i * 2, i * 2 + 2), 16);
  }
  return out;
}

export async function pbkdf2Hex(
  password: string,
  saltHex: string,
  iterations: number,
): Promise<string> {
  const key = await crypto.subtle.importKey(
    "raw",
    new TextEncoder().encode(password),
    { name: "PBKDF2" },
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", salt: hexToBytes(saltHex), iterations, hash: "SHA-256" },
    key,
    256,
  );
  return bytesToHex(new Uint8Array(bits));
}

export function normUsername(username: string): string {
  return username.trim().toLowerCase();
}
