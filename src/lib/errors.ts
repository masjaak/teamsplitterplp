// Extract a user-friendly message from an unknown error.
//
// Convex's `ConvexError` carries the user-safe message on `error.data`, not
// `error.message`. `error.message` typically contains the wire wrapper
// "[CONVEX M(...)] Server Error Called by client" which leaks impl detail
// and tells the user nothing useful.
//
// This helper prefers `.data` (string), falls back to `.message`, ignores
// known-useless wrapper messages, and finally falls back to a Indonesian
// default. Keep callers consistent across the app:
//
//   try { ... } catch (e) {
//     toast.error(extractErrorMessage(e, "Gagal hapus room."));
//   }

const DEFAULT_MESSAGE = "Terjadi kesalahan.";

const WRAPPER_PATTERNS = [
  /^\[CONVEX [A-Z]\(.+?\)\] /, // "[CONVEX M(rooms:deleteRoom)] ..."
  /Server Error Called by client/i,
];

function isUselessWrapper(s: string): boolean {
  return WRAPPER_PATTERNS.some((re) => re.test(s));
}

function asString(v: unknown): string | undefined {
  return typeof v === "string" && v.length > 0 ? v : undefined;
}

/** Returns only structured, server-provided domain codes. */
export function getDomainErrorCode(err: unknown): string | undefined {
  if (err == null || typeof err !== "object") return undefined;
  return asString((err as { data?: { code?: unknown } }).data?.code);
}

export function extractErrorMessage(
  err: unknown,
  fallback: string = DEFAULT_MESSAGE,
): string {
  if (err == null || typeof err !== "object") return fallback;

  // ConvexError-shaped: prefer .data when it's a string. Registration
  // invariants use `{ code, message }` so callers get a stable code while
  // the existing UI still displays only the safe Indonesian message.
  const data = asString((err as { data?: unknown }).data);
  if (data) return data;
  const dataMessage = asString((err as { data?: { message?: unknown } }).data?.message);
  if (dataMessage) return dataMessage;

  // Fall back to .message — but only if it isn't the generic Convex wrapper.
  const message = asString((err as { message?: unknown }).message);
  if (message && !isUselessWrapper(message)) return message;

  return fallback;
}
