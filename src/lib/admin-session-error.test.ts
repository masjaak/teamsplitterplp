// TDD for detecting an admin-session auth error thrown by requireAdmin
// (ConvexError "Sesi admin tidak valid…" / "Akses admin diperlukan.").
// Used by the Database Member route so an expired/stale admin session
// shows a "login admin ulang" prompt instead of a generic crash fallback.

import { describe, it, expect } from "vitest";
import { isAdminSessionError } from "./admin-session-error";

describe("isAdminSessionError", () => {
  it("detects the requireAdmin rejection messages", () => {
    expect(isAdminSessionError({ message: "Sesi admin tidak valid atau sudah kadaluarsa." })).toBe(
      true,
    );
    expect(isAdminSessionError({ message: "Akses admin diperlukan." })).toBe(true);
    expect(isAdminSessionError(new Error("Akses admin diperlukan."))).toBe(true);
    expect(isAdminSessionError("Sesi admin tidak valid")).toBe(true);
  });

  it("reads ConvexError-style nested data.message too", () => {
    expect(isAdminSessionError({ data: { message: "Sesi admin tidak valid." } })).toBe(true);
  });

  it("detects the stable server auth error codes", () => {
    expect(isAdminSessionError({ data: { code: "ADMIN_SESSION_EXPIRED" } })).toBe(true);
    expect(isAdminSessionError({ data: { code: "ADMIN_SESSION_INVALID" } })).toBe(true);
  });

  it("does not turn a structured RBAC denial into an expired session", () => {
    expect(
      isAdminSessionError({
        data: { code: "ADMIN_RBAC_FORBIDDEN", message: "Akses admin ditolak." },
      }),
    ).toBe(false);
  });

  it("reads a ConvexError string payload in .data (browser shape)", () => {
    // new ConvexError("Sesi admin…") surfaces with the text in .data as a string
    // and a generic .message ("Server Error").
    expect(
      isAdminSessionError({
        message: "[Request ID: abc] Server Error",
        data: "Sesi admin tidak valid atau sudah kadaluarsa.",
      }),
    ).toBe(true);
    expect(
      isAdminSessionError({
        message: "[Request ID: abc] Server Error",
        data: "Akses admin diperlukan.",
      }),
    ).toBe(true);
  });

  it("is case-insensitive", () => {
    expect(isAdminSessionError({ message: "AKSES ADMIN diperlukan" })).toBe(true);
  });

  it("returns false for unrelated errors", () => {
    expect(isAdminSessionError({ message: "Cannot read properties of undefined" })).toBe(false);
    expect(isAdminSessionError(new Error("Network request failed"))).toBe(false);
    expect(isAdminSessionError("rows.map is not a function")).toBe(false);
  });

  it("returns false for null/undefined", () => {
    expect(isAdminSessionError(null)).toBe(false);
    expect(isAdminSessionError(undefined)).toBe(false);
  });
});
