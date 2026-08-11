import { existsSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import {
  assessTeamCatalog,
  BRANDED_TEAMS,
  findBrandedTeamByName,
  getBrandedTeam,
  pickRandomBrandedTeams,
} from "./branded-teams";

// Tiny seeded PRNG so test output is deterministic.
function mulberry32(seed: number): () => number {
  let a = seed;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

describe("branded-teams pool", () => {
  it("preserves all 20 existing official team codes", () => {
    const codes = BRANDED_TEAMS.slice(0, 20).map((t) => t.code);
    expect(codes).toEqual([
      "RM",
      "CS",
      "BT",
      "WJ",
      "SL",
      "PRT",
      "KI",
      "LL",
      "PR",
      "LSS",
      "AR",
      "GBB",
      "KM",
      "JAG",
      "WTF",
      "BH",
      "PDP",
      "IIM",
      "TGW",
      "CEC",
    ]);
  });

  it("all team codes are unique", () => {
    const codes = BRANDED_TEAMS.map((t) => t.code);
    expect(new Set(codes).size).toBe(codes.length);
  });

  it("includes the 20 prepared Season 3 name/logo mappings exactly", () => {
    expect(BRANDED_TEAMS.slice(20).map((team) => [team.name, team.logoFile])).toEqual([
      ["Absen Finger Lord", "Absen Finger Lord.png"],
      ["Antar Anak Goldlane", "Antar Anak Goldlane.png"],
      ["Anter Bensin Recall", "Anter Bensin Recall.png"],
      ["Bangun Pagi Winstreak", "Bangun Pagi Winstreak.png"],
      ["Cek Tensi Roamer", "Cek Tensi Roamer.png"],
      ["Cuci Motor Hyper", "Cuci Motor Hyper.png"],
      ["Deadline Jungle", "Deadline Jungle.png"],
      ["Grup WA Teamfight", "Grup WA Teamfight.png"],
      ["Jemuran Split Push", "Jemuran Split Push.png"],
      ["KPR Maniac", "KPR Maniac.png"],
      ["Kasbon EpicComeback", "Kasbon EpicComeback.png"],
      ["Kerja Bakti Turtle", "Kerja Bakti Turtle.png"],
      ["Ketua RT Goldlane", "Ketua RT Goldlane.png"],
      ["Nasi Pandang Jungler", "Nasi Pandang Jungler.png"],
      ["Nonton Bola GAnk", "Nonton Bola GAnk.png"],
      ["Nunggu Gajian Immortal", "Nunggu Gajian Immortal.png"],
      ["Rapat Dadakan", "Rapat Dadakan.png"],
      ["Remote TV Recall", "Remote TV Recall.png"],
      ["Tagihan Turret", "Tagihan Turret.png"],
      ["Kopi Hitam Midlane", "kopihitammidlane.png"],
    ]);
  });

  it("keeps stable catalog keys and logo paths attached to each identity", () => {
    expect(new Set(BRANDED_TEAMS.map((team) => team.key)).size).toBe(BRANDED_TEAMS.length);
    expect(new Set(BRANDED_TEAMS.map((team) => team.logoSrc)).size).toBe(BRANDED_TEAMS.length);
    for (const team of BRANDED_TEAMS) {
      expect(team.key).toBe(team.slug);
      expect(team.logoSrc).toBe(`/team-logos/${encodeURIComponent(team.logoFile)}`);
    }
  });

  it("resolves every catalog logo from the repository public assets", () => {
    for (const team of BRANDED_TEAMS) {
      const asset = fileURLToPath(
        new URL(`../../public/team-logos/${encodeURIComponent(team.logoFile)}`, import.meta.url),
      );
      expect(existsSync(asset), team.name).toBe(true);
    }
  });

  it("reports a ready 32-team catalog and rejects duplicate or missing identities", () => {
    expect(assessTeamCatalog(32)).toMatchObject({
      requiredTeamCount: 32,
      availableCatalogCount: 40,
      uniqueCatalogCount: 40,
      canAssignCatalog: true,
      invalidCatalogEntries: [],
      missingLogoEntries: [],
    });

    const duplicateName = { ...BRANDED_TEAMS[0], key: "different-key" };
    const duplicate = assessTeamCatalog(32, [...BRANDED_TEAMS, duplicateName]);
    expect(duplicate.canAssignCatalog).toBe(false);
    expect(duplicate.duplicateNameEntries).toContain("ronda midlane");

    const missingLogo = { ...BRANDED_TEAMS[0], logoFile: "", logoSrc: "" };
    const missing = assessTeamCatalog(1, [missingLogo]);
    expect(missing.canAssignCatalog).toBe(false);
    expect(missing.missingLogoEntries).toEqual([BRANDED_TEAMS[0].name]);
  });

  it("Push Rank RT uses code PRT (not PR)", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Push Rank RT");
    expect(team?.code).toBe("PRT");
  });

  it("Panik Recall uses code PR (not PN)", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Panik Recall");
    expect(team?.code).toBe("PR");
  });

  it("Lord Sebelum Subuh uses code LSS", () => {
    const team = BRANDED_TEAMS.find((t) => t.name === "Lord Sebelum Subuh");
    expect(team?.code).toBe("LSS");
  });

  it("getBrandedTeam handles modulo wraparound", () => {
    expect(getBrandedTeam(1).code).toBe("RM");
    expect(getBrandedTeam(20).code).toBe("CEC");
    expect(getBrandedTeam(21).name).toBe("Absen Finger Lord");
    expect(getBrandedTeam(0).name).toBe("Kopi Hitam Midlane");
  });

  it("findBrandedTeamByName matches case-insensitive", () => {
    const a = findBrandedTeamByName("cicilan savage");
    expect(a.code).toBe("CS");
    const b = findBrandedTeamByName("CICILAN SAVAGE");
    expect(b.code).toBe("CS");
  });

  it("findBrandedTeamByName returns neutral fallback for unknown names", () => {
    const result = findBrandedTeamByName("Some Random Squad");
    expect(result.name).toBe("Some Random Squad");
    expect(result.logoSrc).toBe("");
  });
});

describe("pickRandomBrandedTeams", () => {
  it("returns exactly `count` teams", () => {
    expect(pickRandomBrandedTeams(4, Math.random)).toHaveLength(4);
    expect(pickRandomBrandedTeams(10, Math.random)).toHaveLength(10);
  });

  it("returned teams are unique when count <= 10", () => {
    const result = pickRandomBrandedTeams(7, mulberry32(42));
    const codes = result.map((t) => t.code);
    expect(new Set(codes).size).toBe(7);
  });

  it("returns nothing for non-positive count", () => {
    expect(pickRandomBrandedTeams(0, Math.random)).toEqual([]);
    expect(pickRandomBrandedTeams(-3, Math.random)).toEqual([]);
  });

  it("does NOT always pick the first N teams (anti-bias regression)", () => {
    // The bug we're fixing: previously admin used BRANDED_TEAMS.slice(0, N)
    // so Splits always produced [RM, CS, BT, WJ]. With random selection,
    // running 50 different splits with different seeds should produce at
    // least one selection that does NOT start with RM.
    let nonDefaultCount = 0;
    for (let seed = 1; seed <= 50; seed++) {
      const result = pickRandomBrandedTeams(4, mulberry32(seed));
      const firstFour = result.map((t) => t.code).join(",");
      if (firstFour !== "RM,CS,BT,WJ") nonDefaultCount++;
    }
    expect(nonDefaultCount).toBeGreaterThan(40);
  });

  it("seeded shuffle is deterministic", () => {
    const a = pickRandomBrandedTeams(5, mulberry32(123));
    const b = pickRandomBrandedTeams(5, mulberry32(123));
    expect(a.map((t) => t.code)).toEqual(b.map((t) => t.code));
  });

  it("different seeds usually produce different selections", () => {
    const a = pickRandomBrandedTeams(4, mulberry32(1)).map((t) => t.code);
    const b = pickRandomBrandedTeams(4, mulberry32(99)).map((t) => t.code);
    expect(a).not.toEqual(b);
  });

  it("does not mutate BRANDED_TEAMS pool order", () => {
    const before = BRANDED_TEAMS.map((t) => t.code);
    pickRandomBrandedTeams(7, mulberry32(7));
    const after = BRANDED_TEAMS.map((t) => t.code);
    expect(after).toEqual(before);
  });

  it("rejects requests larger than catalog capacity instead of reusing identities", () => {
    expect(() => pickRandomBrandedTeams(BRANDED_TEAMS.length + 1, mulberry32(5))).toThrow(
      "Team catalog hanya memiliki 40 identity untuk 41 team.",
    );
  });

  it("scopes uniqueness to one tournament and permits cross-tournament reuse", () => {
    const tournamentA = pickRandomBrandedTeams(32, mulberry32(7));
    const tournamentB = pickRandomBrandedTeams(16, mulberry32(7));
    expect(new Set(tournamentA.map((team) => team.key)).size).toBe(32);
    expect(new Set(tournamentB.map((team) => team.key)).size).toBe(16);
    expect(tournamentB.every((team) => tournamentA.some((used) => used.key === team.key))).toBe(
      true,
    );
  });

  it("blocks atomically when active catalog capacity is insufficient", () => {
    const activeCatalog = BRANDED_TEAMS.slice(0, 39);
    expect(() => pickRandomBrandedTeams(40, mulberry32(1), activeCatalog)).toThrow(
      "Team catalog hanya memiliki 39 identity untuk 40 team.",
    );
  });
});
