import { describe, expect, it } from "vitest";
import { buildShareText, getRoleQuote } from "./share-team";

// Pure share-text builder for the "Share My Team" action.
//
// State-shape input (no DB lookups inside):
//   nickname     — primary identity (fallback: registration name → "—")
//   teamName     — assigned team (always required by caller; HasTeam state)
//   teamCode     — short code (e.g. "RM")
//   role         — final role (assigned_role > main_role > secondary_role > "Flex")
//   opponentCode — short code or null when match not yet generated
//   roomUrl      — full URL to the public room
//
// Output: WhatsApp-friendly multi-line text. No emoji-blasting, no
// trailing whitespace, no double-blank lines.

describe("buildShareText", () => {
  const base = {
    nickname: "DaddyMissWar",
    teamName: "Ronda Midlane",
    teamCode: "RM",
    role: "Midlaner",
    opponentCode: "SL",
    roomUrl: "https://tsplp.app/room/MABAR-001",
  };

  it("renders the full template when all data is present", () => {
    const text = buildShareText(base);
    expect(text).toContain("🔥 TEAM GUE MALAM INI");
    expect(text).toContain("DaddyMissWar");
    expect(text).toContain("Team: Ronda Midlane (RM)");
    expect(text).toContain("Role: Midlaner");
    expect(text).toContain("RM vs SL");
    expect(text).toContain("Cek roster:");
    expect(text).toContain("https://tsplp.app/room/MABAR-001");
  });

  it("includes a role-based quote", () => {
    const text = buildShareText({ ...base, role: "Roamer" });
    expect(text).toContain(getRoleQuote("Roamer"));
  });

  it("opponent missing → 'Menunggu jadwal match dari admin'", () => {
    const text = buildShareText({ ...base, opponentCode: null });
    expect(text).toContain("Menunggu jadwal match dari admin");
    // Don't accidentally render 'RM vs '
    expect(text).not.toContain("vs null");
    expect(text).not.toMatch(/vs\s*$/m);
  });

  it("falls back to 'Flex' role + Flex quote when role is empty", () => {
    const text = buildShareText({ ...base, role: "" });
    expect(text).toContain("Role: Flex");
    expect(text).toContain(getRoleQuote("Flex"));
  });

  it("does not emit double-blank lines", () => {
    const text = buildShareText(base);
    expect(text).not.toContain("\n\n\n");
  });

  it("output ends without trailing whitespace", () => {
    const text = buildShareText(base);
    expect(text).toBe(text.trimEnd());
  });

  it("is deterministic — same input → same output", () => {
    expect(buildShareText(base)).toBe(buildShareText(base));
  });
});

describe("getRoleQuote", () => {
  it("returns the user-spec'd quote for each canonical role", () => {
    expect(getRoleQuote("Roamer")).toBe("Buka map, bukan buka masalah.");
    expect(getRoleQuote("Jungler")).toBe(
      "Objektif aman, retri jangan meleset.",
    );
    expect(getRoleQuote("Midlaner")).toBe("Rotasi dulu, ego nanti.");
    expect(getRoleQuote("Goldlaner")).toBe(
      "Farming rapi, war siap jadi damage dealer.",
    );
    expect(getRoleQuote("Explaner")).toBe("Kuat di lane, kuat juga cicilan.");
    expect(getRoleQuote("Flex")).toBe("Siap isi role, siap disalahin juga.");
  });

  it("unknown role falls back to the Flex quote", () => {
    expect(getRoleQuote("Tank")).toBe(getRoleQuote("Flex"));
    expect(getRoleQuote("")).toBe(getRoleQuote("Flex"));
    expect(getRoleQuote("Carry")).toBe(getRoleQuote("Flex"));
  });

  it("is case-insensitive on the role key", () => {
    expect(getRoleQuote("midlaner")).toBe(getRoleQuote("Midlaner"));
    expect(getRoleQuote("MIDLANER")).toBe(getRoleQuote("Midlaner"));
  });
});
