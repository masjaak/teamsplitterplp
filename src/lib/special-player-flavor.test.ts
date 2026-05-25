import { describe, expect, it } from "vitest";
import { getSpecialPlayerFlavor } from "./special-player-flavor";

// Internal in-joke flavor lines for known mabar regulars. Pure
// helper, no DB, no schema field. Returns null for everyone else
// so the Player Card layout stays untouched for the 99% case.
//
// Never harsh / shaming / toxic. Playful only.

describe("getSpecialPlayerFlavor", () => {
  describe("Pablo Honey — two-game charger break", () => {
    const expected = "Dua game dulu, charger memanggil.";

    it("matches uppercase 'PABLO HONEY'", () => {
      expect(getSpecialPlayerFlavor("PABLO HONEY")).toBe(expected);
    });

    it("matches lowercase 'pablo honey'", () => {
      expect(getSpecialPlayerFlavor("pablo honey")).toBe(expected);
    });

    it("matches messy whitespace ' Pablo  Honey '", () => {
      expect(getSpecialPlayerFlavor(" Pablo  Honey ")).toBe(expected);
    });

    it("matches mixed casing 'PaBlo HoneY'", () => {
      expect(getSpecialPlayerFlavor("PaBlo HoneY")).toBe(expected);
    });

    it("does not match a partial substring like 'Pablo'", () => {
      expect(getSpecialPlayerFlavor("Pablo")).toBeNull();
    });

    it("does not match a superstring like 'Pablo Honeyx'", () => {
      expect(getSpecialPlayerFlavor("Pablo Honeyx")).toBeNull();
    });
  });

  describe("El Jumawa — sometimes ilang-ilangan", () => {
    const expected = "Kadang hilang dari map, tapi tetap dinanti.";

    it("matches uppercase 'EL JUMAWA'", () => {
      expect(getSpecialPlayerFlavor("EL JUMAWA")).toBe(expected);
    });

    it("matches lowercase 'el jumawa'", () => {
      expect(getSpecialPlayerFlavor("el jumawa")).toBe(expected);
    });

    it("matches messy whitespace ' El   Jumawa '", () => {
      expect(getSpecialPlayerFlavor(" El   Jumawa ")).toBe(expected);
    });
  });

  describe("Default + edge cases", () => {
    it("returns null for unknown nicknames", () => {
      expect(getSpecialPlayerFlavor("Lancelot")).toBeNull();
      expect(getSpecialPlayerFlavor("Random Player")).toBeNull();
    });

    it("returns null for empty / whitespace-only", () => {
      expect(getSpecialPlayerFlavor("")).toBeNull();
      expect(getSpecialPlayerFlavor("   ")).toBeNull();
    });

    it("returns null for non-string defensively", () => {
      expect(getSpecialPlayerFlavor(undefined as never)).toBeNull();
      expect(getSpecialPlayerFlavor(null as never)).toBeNull();
      expect(getSpecialPlayerFlavor(42 as never)).toBeNull();
    });

    it("must NOT mutate the input nickname", () => {
      const input = "  Pablo  Honey  ";
      getSpecialPlayerFlavor(input);
      expect(input).toBe("  Pablo  Honey  ");
    });

    it("returns a stable string for the same matched nickname (deterministic)", () => {
      const a = getSpecialPlayerFlavor("PABLO HONEY");
      const b = getSpecialPlayerFlavor("pablo honey");
      const c = getSpecialPlayerFlavor("PaBlo HoneY");
      expect(a).toBe(b);
      expect(b).toBe(c);
    });
  });
});
