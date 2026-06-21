// Detect an admin-session auth rejection thrown by `requireAdmin`
// (convex/admin_auth.ts): "Sesi admin tidak valid atau sudah kadaluarsa."
// or "Akses admin diperlukan." Pure + framework-free.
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
    const e = error as { message?: unknown; data?: { message?: unknown } };
    if (typeof e.message === "string") return e.message;
    if (e.data && typeof e.data.message === "string") return e.data.message;
  }
  return String(error);
}

export function isAdminSessionError(error: unknown): boolean {
  const msg = extractMessage(error).toLowerCase();
  if (!msg) return false;
  return msg.includes("sesi admin") || msg.includes("akses admin");
}
