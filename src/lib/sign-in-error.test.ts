import { describe, expect, it } from "vitest";
import { mapSignInError } from "./sign-in-error";

// Maps Clerk sign-in error codes → readable Indonesian copy.
// Pure: takes (code, message) and returns a member-facing string.
describe("mapSignInError", () => {
  it("wrong identifier or password → generic credential message", () => {
    expect(mapSignInError("form_identifier_not_found", "")).toMatch(
      /atau password salah/i,
    );
    expect(mapSignInError("form_password_incorrect", "")).toMatch(
      /atau password salah/i,
    );
  });

  it("username strategy not enabled on instance → actionable hint", () => {
    expect(mapSignInError("strategy_for_user_invalid", "")).toMatch(
      /username belum aktif/i,
    );
    expect(mapSignInError("identifier_not_allowed", "")).toMatch(
      /username belum aktif/i,
    );
  });

  it("rate limited → readable", () => {
    expect(mapSignInError("too_many_requests", "")).toMatch(/coba lagi/i);
  });

  it("session already exists → readable", () => {
    expect(mapSignInError("session_exists", "")).toMatch(/udah login/i);
  });

  it("unknown code → falls back to provided message or generic", () => {
    expect(mapSignInError("some_unknown_code", "Pesan dari server")).toBe(
      "Pesan dari server",
    );
    expect(mapSignInError("some_unknown_code", "")).toMatch(/gagal login/i);
  });

  it("never returns empty string", () => {
    for (const code of [
      "form_identifier_not_found",
      "form_password_incorrect",
      "strategy_for_user_invalid",
      "too_many_requests",
      "session_exists",
      "weird",
    ]) {
      expect(mapSignInError(code, "").length).toBeGreaterThan(0);
    }
  });
});
