import { describe, expect, it } from "vitest";
import {
  normalizeRoomSlug,
  validateRoomSlug,
  RESERVED_SLUGS,
} from "./room-slug";

// ---------------------------------------------------------------------------
// State machine fixture (per agent_rule.txt — documented in tests):
//
//   raw input
//     ↓ normalize
//   normalized
//     ↓ validate
//   { ok: true, slug } | { ok: false, error: <one of 4 messages> }
//
//   server then also runs a uniqueness check, which adds:
//   { ok: false, error: "Link room ini sudah dipakai. Coba nama lain." }
// ---------------------------------------------------------------------------

describe("normalizeRoomSlug — happy-path normalization", () => {
  it("lowercases input", () => {
    expect(normalizeRoomSlug("Mabar-Malam-Ini")).toBe("mabar-malam-ini");
  });

  it("trims whitespace", () => {
    expect(normalizeRoomSlug("  mabar-malam  ")).toBe("mabar-malam");
  });

  it("replaces spaces with hyphens", () => {
    expect(normalizeRoomSlug("Mabar Malam Ini")).toBe("mabar-malam-ini");
  });

  it("removes invalid characters", () => {
    expect(normalizeRoomSlug("mabar!malam@ini#")).toBe("mabarmalamini");
  });

  it("collapses repeated hyphens into one", () => {
    expect(normalizeRoomSlug("mabar--malam---ini")).toBe("mabar-malam-ini");
  });

  it("strips leading and trailing hyphens", () => {
    expect(normalizeRoomSlug("-mabar-")).toBe("mabar");
    expect(normalizeRoomSlug("---abc---")).toBe("abc");
  });

  it("converts underscores to hyphens then collapses", () => {
    expect(normalizeRoomSlug("mabar_malam_ini")).toBe("mabar-malam-ini");
  });

  it("returns empty string when nothing usable remains", () => {
    expect(normalizeRoomSlug("---")).toBe("");
    expect(normalizeRoomSlug("!!!")).toBe("");
    expect(normalizeRoomSlug("")).toBe("");
    expect(normalizeRoomSlug("   ")).toBe("");
  });
});

describe("validateRoomSlug — happy path", () => {
  it("accepts valid slug", () => {
    expect(validateRoomSlug("mabar-malam-ini")).toEqual({ ok: true });
    expect(validateRoomSlug("plp-jumat")).toEqual({ ok: true });
    expect(validateRoomSlug("mabar-003")).toEqual({ ok: true });
    expect(validateRoomSlug("season-1")).toEqual({ ok: true });
    expect(validateRoomSlug("abc")).toEqual({ ok: true });
  });

  it("accepts a 40-character slug (boundary)", () => {
    const slug = "a".repeat(40);
    expect(validateRoomSlug(slug)).toEqual({ ok: true });
  });

  it("accepts a 3-character slug (boundary)", () => {
    expect(validateRoomSlug("abc")).toEqual({ ok: true });
  });
});

describe("validateRoomSlug — invalid-path rejections", () => {
  it("rejects too short with the spec'd error", () => {
    expect(validateRoomSlug("ab")).toEqual({
      ok: false,
      error: "Link room minimal 3 karakter.",
    });
    expect(validateRoomSlug("")).toEqual({
      ok: false,
      error: "Link room minimal 3 karakter.",
    });
  });

  it("rejects too long with the spec'd error", () => {
    const slug = "a".repeat(41);
    expect(validateRoomSlug(slug)).toEqual({
      ok: false,
      error: "Link room maksimal 40 karakter.",
    });
  });

  it("rejects uppercase with the format error", () => {
    expect(validateRoomSlug("Mabar-Malam-Ini")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects underscore / non-hyphen separators", () => {
    expect(validateRoomSlug("mabar_malam")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects punctuation", () => {
    expect(validateRoomSlug("mabar!")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects leading hyphen", () => {
    expect(validateRoomSlug("-mabar")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects trailing hyphen", () => {
    expect(validateRoomSlug("mabar-")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects double hyphen", () => {
    expect(validateRoomSlug("mabar--malam")).toEqual({
      ok: false,
      error: "Gunakan huruf kecil, angka, dan tanda strip saja.",
    });
  });

  it("rejects reserved slugs with the dedicated error message", () => {
    for (const reserved of RESERVED_SLUGS) {
      expect(validateRoomSlug(reserved)).toEqual({
        ok: false,
        error: "Link room ini tidak bisa dipakai. Coba nama lain.",
      });
    }
  });

  it("reserved check is case-insensitive on already-normalized input", () => {
    // After normalization input is lowercase; the validator only sees lowercase.
    // We assert the lowercase reserved entries are caught.
    expect(validateRoomSlug("admin")).toEqual({
      ok: false,
      error: "Link room ini tidak bisa dipakai. Coba nama lain.",
    });
  });
});

describe("RESERVED_SLUGS list completeness (per spec)", () => {
  it("contains the slugs called out in the brief", () => {
    const expected = [
      "admin",
      "room",
      "rooms",
      "league",
      "api",
      "login",
      "settings",
      "dashboard",
      "home",
      "new",
      "create",
    ];
    for (const s of expected) {
      expect(RESERVED_SLUGS).toContain(s);
    }
  });
});
