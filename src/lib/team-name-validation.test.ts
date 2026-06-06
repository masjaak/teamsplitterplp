import { describe, it, expect } from "vitest";
import {
  validateTeamName,
  TEAM_NAME_MAX_LENGTH,
} from "./team-name-validation";

// ---------------------------------------------------------------------------
// State machine: team name validation
// ---------------------------------------------------------------------------
//
// Single source of truth for "is this string an acceptable team name?".
// Used on the CLIENT (Tournament Builder pool input — instant feedback)
// AND on the SERVER (`convex/brackets.ts` Phase 8.1 mutations — never
// trust the client). One module, one rule set, one test fixture.
//
// Constraints:
//   - non-empty after trim
//   - length ≤ TEAM_NAME_MAX_LENGTH (graceful UX limit, not a security
//     boundary)
//   - no embedded newlines / control characters (sanitised input)
//
// We DO NOT enforce "unique among existing teams" here — that's a
// caller concern (assignTeamToSlot already checks duplicate slot
// occupancy with case-insensitive compare). This module is the pure
// per-string validator.
//
// Output is a tagged union so callers can render the error message
// without re-deriving anything.

describe("validateTeamName", () => {
  it("accepts a normal trimmed name", () => {
    expect(validateTeamName("Squirtle Squad")).toEqual({
      ok: true,
      cleaned: "Squirtle Squad",
    });
  });

  it("trims surrounding whitespace before validating", () => {
    expect(validateTeamName("   Alpha   ")).toEqual({
      ok: true,
      cleaned: "Alpha",
    });
  });

  it("preserves single internal spaces", () => {
    expect(validateTeamName("Tim   Mantap")).toEqual({
      ok: true,
      cleaned: "Tim   Mantap",
    });
  });

  it("rejects empty string", () => {
    const out = validateTeamName("");
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message.toLowerCase()).toMatch(/kosong|wajib/);
  });

  it("rejects whitespace-only string", () => {
    const out = validateTeamName("    \t  ");
    expect(out.ok).toBe(false);
    if (!out.ok) expect(out.message.toLowerCase()).toMatch(/kosong|wajib/);
  });

  it("rejects null / undefined defensively", () => {
    expect(validateTeamName(null as unknown as string).ok).toBe(false);
    expect(validateTeamName(undefined as unknown as string).ok).toBe(false);
  });

  it("rejects non-string input defensively", () => {
    expect(validateTeamName(42 as unknown as string).ok).toBe(false);
    expect(validateTeamName({} as unknown as string).ok).toBe(false);
  });

  it("accepts a name exactly at TEAM_NAME_MAX_LENGTH", () => {
    const at = "a".repeat(TEAM_NAME_MAX_LENGTH);
    expect(validateTeamName(at)).toEqual({ ok: true, cleaned: at });
  });

  it("rejects a name longer than TEAM_NAME_MAX_LENGTH", () => {
    const over = "a".repeat(TEAM_NAME_MAX_LENGTH + 1);
    const out = validateTeamName(over);
    expect(out.ok).toBe(false);
    if (!out.ok)
      expect(out.message).toContain(String(TEAM_NAME_MAX_LENGTH));
  });

  it("counts length AFTER trim", () => {
    // 60 spaces + "Alpha" + 60 spaces = trimmed to "Alpha" (5 chars). Accept.
    const padded = " ".repeat(60) + "Alpha" + " ".repeat(60);
    expect(validateTeamName(padded)).toEqual({
      ok: true,
      cleaned: "Alpha",
    });
  });

  it("rejects names containing newline", () => {
    expect(validateTeamName("Tim\nMantap").ok).toBe(false);
    expect(validateTeamName("Tim\r\nMantap").ok).toBe(false);
  });

  it("rejects names containing tab or other control characters", () => {
    expect(validateTeamName("Tim\tMantap").ok).toBe(false);
    expect(validateTeamName("Tim\u0000End").ok).toBe(false);
    expect(validateTeamName("Tim\u0007Bell").ok).toBe(false);
  });

  it("accepts unicode names (emoji, non-Latin)", () => {
    expect(validateTeamName("チーム アルファ")).toEqual({
      ok: true,
      cleaned: "チーム アルファ",
    });
    expect(validateTeamName("Alpha 🔥").ok).toBe(true);
  });

  it("TEAM_NAME_MAX_LENGTH is a sensible UX bound", () => {
    // We don't pin the exact value (so it can be tuned without
    // breaking external callers), but it should sit in the 32–256
    // range — long enough for branded names, short enough to fit a
    // mobile match card without wrapping forever.
    expect(TEAM_NAME_MAX_LENGTH).toBeGreaterThanOrEqual(32);
    expect(TEAM_NAME_MAX_LENGTH).toBeLessThanOrEqual(256);
  });
});
