import { getDomainErrorCode } from "./errors";

// Detect an admin-session auth rejection thrown by `requireAdmin`
// (convex/admin_auth.ts): stable ADMIN_SESSION_EXPIRED / ADMIN_SESSION_INVALID
// codes, plus legacy safe messages. Pure + framework-free.
//
// When an admin's session token is missing/expired/invalid server-side
// (e.g. minted against a different deployment, or the session row is
// gone), every admin query throws this ConvexError. The Database Member
// route uses this to show a "login admin ulang" prompt instead of a
// generic crash fallback. NEVER weakens the server-side gate.

function extractMessage(error: unknown): string {
  if (error == null) return "";
  if (typeof error === "string") return error;
  if (typeof error === "object") {
    const e = error as { message?: unknown; data?: unknown };
    const parts: string[] = [];
    // Plain Error / wrapped client error message.
    if (typeof e.message === "string") parts.push(e.message);
    // ConvexError payload: `new ConvexError("…")` surfaces as a string in
    // `.data`; `new ConvexError({ message })` surfaces as `.data.message`.
    if (typeof e.data === "string") {
      parts.push(e.data);
    } else if (e.data && typeof e.data === "object") {
      const m = (e.data as { message?: unknown }).message;
      if (typeof m === "string") parts.push(m);
    }
    if (parts.length > 0) return parts.join(" ");
  }
  return String(error);
}

export function isAdminSessionError(error: unknown): boolean {
  const code = getDomainErrorCode(error);
  if (code === "ADMIN_SESSION_EXPIRED" || code === "ADMIN_SESSION_INVALID") return true;
  if (code) return false;
  const msg = extractMessage(error).toLowerCase();
  if (!msg) return false;
  return (
    msg.includes("sesi admin") ||
    msg.includes("akses admin ditolak") ||
    msg.includes("akses admin diperlukan")
  );
}
