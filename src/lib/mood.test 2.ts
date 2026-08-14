import { describe, expect, it } from "vitest";
import { MOODS, isValidMood, type Mood } from "./mood";

// Optional player-mood field. Lightweight, controlled-vocabulary
// only. NEVER influences split / balance / room health — pure
// flavor for the Player Card.
//
// State machine:
//   submit form with empty/undefined  → allowed
//   submit form with a known MOODS[i] → allowed
//   submit form with anything else    → rejected (server-side)

describe("MOODS — controlled vocabulary", () => {
  it("contains exactly the 7 documented options in spec order", () => {
    expect(MOODS).toEqual([
      "Santai aja",
      "Ngantuk tapi gas",
      "Cari hiburan",
      "Butuh win",
      "Nunggu aman",
      "Lagi cooldown hidup",
      "War tipis-tipis",
    ]);
  });

  it("Mood type accepts only listed entries", () => {
    // Compile-time + runtime check via the validator below.
    const known: Mood = "Butuh win";
    expect(isValidMood(known)).toBe(true);
  });
});

describe("isValidMood — server-side gate", () => {
  it("accepts each known mood verbatim", () => {
    for (const m of MOODS) {
      expect(isValidMood(m)).toBe(true);
    }
  });

  it("accepts empty string (form left blank)", () => {
    expect(isValidMood("")).toBe(true);
  });

  it("accepts undefined / null (mood not provided at all)", () => {
    expect(isValidMood(undefined)).toBe(true);
    expect(isValidMood(null)).toBe(true);
  });

  it("rejects arbitrary user-typed strings", () => {
    expect(isValidMood("ngantuk")).toBe(false); // close but lowercase
    expect(isValidMood("hyped")).toBe(false);
    expect(isValidMood("<script>alert(1)</script>")).toBe(false);
  });

  it("rejects whitespace-only and weird casing variants (controlled vocabulary)", () => {
    // Mood comes from a select; we don't normalize on the server
    // because forwarding the canonical option is the form's job.
    expect(isValidMood("   ")).toBe(false);
    expect(isValidMood("santai aja")).toBe(false);
    expect(isValidMood(" Santai aja ")).toBe(false);
  });

  it("rejects non-string types defensively", () => {
    expect(isValidMood(42 as never)).toBe(false);
    expect(isValidMood({} as never)).toBe(false);
  });
});
