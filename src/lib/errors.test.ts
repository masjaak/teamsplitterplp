import { describe, expect, it } from "vitest";
import { extractErrorMessage, getDomainErrorCode } from "./errors";

// ---------------------------------------------------------------------------
// Convex's ConvexError sends its user-safe message via `e.data`, not
// `e.message`. `e.message` ends up containing the wire-format wrapper
// like "[CONVEX M(rooms:deleteRoom)] Server Error Called by client".
//
// Our toast handlers had been reading `e.message` everywhere, which is why
// users saw "Server Error Called by client" instead of the actual
// Indonesian error text. extractErrorMessage prefers `e.data` (string),
// then falls back to `e.message`, then to a default — so callers can use
// it uniformly regardless of which kind of error they got.
// ---------------------------------------------------------------------------

describe("extractErrorMessage", () => {
  it("returns the .data string when present (ConvexError shape)", () => {
    const e = { data: "Room ini sudah punya player.", message: "Server Error" };
    expect(extractErrorMessage(e)).toBe("Room ini sudah punya player.");
  });

  it("falls back to .message when .data is absent", () => {
    const e = new Error("Plain Error message");
    expect(extractErrorMessage(e)).toBe("Plain Error message");
  });

  it("falls back to .message when .data is not a string", () => {
    const e = { data: { nested: "object" }, message: "Use this instead" };
    expect(extractErrorMessage(e)).toBe("Use this instead");
  });

  it("uses the safe message from a typed Convex domain error", () => {
    const e = {
      data: { code: "ROOM_FULL", message: "Slot mabar sudah penuh." },
      message: "Server Error",
    };
    expect(extractErrorMessage(e)).toBe("Slot mabar sudah penuh.");
  });

  it("reads a typed domain code without treating ordinary errors as update-required", () => {
    expect(getDomainErrorCode({ data: { code: "CLIENT_UPDATE_REQUIRED" } })).toBe(
      "CLIENT_UPDATE_REQUIRED",
    );
    expect(getDomainErrorCode(new Error("ROOM_FULL"))).toBeUndefined();
  });

  it("falls back to .message when .data is an empty string", () => {
    const e = { data: "", message: "Use this instead" };
    expect(extractErrorMessage(e)).toBe("Use this instead");
  });

  it("returns the default when neither .data nor .message is usable", () => {
    expect(extractErrorMessage(null, "Default.")).toBe("Default.");
    expect(extractErrorMessage(undefined, "Default.")).toBe("Default.");
    expect(extractErrorMessage({}, "Default.")).toBe("Default.");
    expect(extractErrorMessage("plain string", "Default.")).toBe("Default.");
  });

  it("uses the built-in default when none is provided", () => {
    expect(extractErrorMessage(null)).toBe("Terjadi kesalahan.");
    expect(extractErrorMessage({})).toBe("Terjadi kesalahan.");
  });

  it("ignores .message when it's the Convex generic wrapper text", () => {
    // Important: even if .data is missing, we should not show the
    // "[CONVEX M(...)] Server Error Called by client" wrapper to users —
    // it leaks impl detail and tells them nothing useful.
    const e = {
      message:
        "[CONVEX M(rooms:deleteRoom)] [Request ID: abc123] Server Error Called by client",
    };
    expect(extractErrorMessage(e, "Gagal hapus.")).toBe("Gagal hapus.");
  });
});
