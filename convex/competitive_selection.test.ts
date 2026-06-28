import { describe, expect, it } from "vitest";
import {
  getCompetitiveRankScore,
  getCompetitiveSelectionPatch,
  normalizeCompetitiveSelectionStatus,
  previewCompetitiveSelection,
  type CompetitiveSelectionPlayer,
} from "./competitive_selection";

function player(
  id: string,
  opts: Partial<CompetitiveSelectionPlayer> = {},
): CompetitiveSelectionPlayer {
  return {
    _id: id,
    name: opts.name ?? `Player ${id}`,
    nickname: opts.nickname ?? `Nick ${id}`,
    mainRole: opts.mainRole ?? "Roamer",
    rank: opts.rank ?? "Mythic",
    rankStars: opts.rankStars,
    status: opts.status ?? "Ready",
    isValid: opts.isValid ?? true,
    createdAt: opts.createdAt ?? 1000,
    manualEntrySource: opts.manualEntrySource,
  };
}

describe("competitive selection preview", () => {
  it("scores ranks using the competitive ladder", () => {
    expect(getCompetitiveRankScore("Mythical Immortal")).toBe(100);
    expect(getCompetitiveRankScore("Mythical Glory")).toBe(90);
    expect(getCompetitiveRankScore("Mythical Honor")).toBe(80);
    expect(getCompetitiveRankScore("Mythic")).toBe(70);
    expect(getCompetitiveRankScore("Legend")).toBe(60);
    expect(getCompetitiveRankScore("Epic")).toBe(50);
    expect(getCompetitiveRankScore("Grandmaster")).toBe(40);
    expect(getCompetitiveRankScore("Master")).toBe(30);
    expect(getCompetitiveRankScore("Elite")).toBe(20);
    expect(getCompetitiveRankScore("Warrior")).toBe(10);
    expect(getCompetitiveRankScore("Unranked / Classic Player")).toBe(0);
    expect(getCompetitiveRankScore("Unknown Rank")).toBeNull();
  });

  it("marks top 3 per role as Selected and the fourth as Waitlist", () => {
    const result = previewCompetitiveSelection([
      player("a", { rank: "Mythical Immortal" }),
      player("b", { rank: "Mythical Glory" }),
      player("c", { rank: "Mythic" }),
      player("d", { rank: "Legend" }),
    ]);

    expect(result.map((row) => [row.playerId, row.selectionStatus])).toEqual([
      ["a", "Selected"],
      ["b", "Selected"],
      ["c", "Selected"],
      ["d", "Waitlist"],
    ]);
  });

  it("orders higher rank ahead of lower rank within a role", () => {
    const result = previewCompetitiveSelection([
      player("low", { rank: "Epic" }),
      player("high", { rank: "Mythical Glory" }),
      player("mid", { rank: "Mythic" }),
    ]);

    expect(result.map((row) => row.playerId)).toEqual(["high", "mid", "low"]);
    expect(result.map((row) => row.rankPositionInRole)).toEqual([1, 2, 3]);
  });

  it("uses registration time then player id as stable tie-breakers", () => {
    const result = previewCompetitiveSelection([
      player("b", { rank: "Mythic", createdAt: 2000 }),
      player("c", { rank: "Mythic", createdAt: 1000 }),
      player("a", { rank: "Mythic", createdAt: 1000 }),
    ]);

    expect(result.map((row) => row.playerId)).toEqual(["a", "c", "b"]);
  });

  it("defaults missing rankStars to 0 and exposes stars for Mythic-level ranks", () => {
    const [row] = previewCompetitiveSelection([player("a", { rank: "Mythic" })]);

    expect(row.rankStars).toBe(0);
    expect(row.rankScore).toBe(700000);
  });

  it("orders the same rank by higher rankStars first", () => {
    const result = previewCompetitiveSelection([
      player("low-stars", { rank: "Mythical Immortal", rankStars: 110 }),
      player("high-stars", { rank: "Mythical Immortal", rankStars: 150 }),
    ]);

    expect(result.map((row) => row.playerId)).toEqual(["high-stars", "low-stars"]);
  });

  it("does not let lower-rank stars beat a higher rank tier", () => {
    const result = previewCompetitiveSelection([
      player("glory-many-stars", { rank: "Mythical Glory", rankStars: 9999 }),
      player("immortal-no-stars", { rank: "Mythical Immortal", rankStars: 0 }),
    ]);

    expect(result.map((row) => row.playerId)).toEqual(["immortal-no-stars", "glory-many-stars"]);
  });

  it("marks missing role as Needs Review", () => {
    const [row] = previewCompetitiveSelection([player("a", { mainRole: "" })]);

    expect(row.selectionStatus).toBe("Needs Review");
    expect(row.selectionReason).toBe("Role utama belum diisi.");
  });

  it("marks invalid role as Needs Review", () => {
    const [row] = previewCompetitiveSelection([player("a", { mainRole: "Mage" })]);

    expect(row.selectionStatus).toBe("Needs Review");
    expect(row.selectionReason).toBe("Role utama tidak valid untuk seleksi kompetitif.");
  });

  it("handles missing rank safely as Needs Review", () => {
    const [row] = previewCompetitiveSelection([player("a", { rank: "" })]);

    expect(row.selectionStatus).toBe("Needs Review");
    expect(row.rankScore).toBeNull();
    expect(row.selectionReason).toBe("Rank belum diisi.");
  });

  it("allows a manual player with valid role and rank to be Selected", () => {
    const [row] = previewCompetitiveSelection([
      player("manual", { manualEntrySource: "admin_manual", mainRole: "Jungler" }),
    ]);

    expect(row.selectionStatus).toBe("Selected");
    expect(row.manualEntrySource).toBe("admin_manual");
  });

  it("excludes invalid player rows from the preview", () => {
    const result = previewCompetitiveSelection([
      player("invalid-flag", { isValid: false }),
      player("invalid-status", { status: "Invalid" }),
      player("valid"),
    ]);

    expect(result.map((row) => row.playerId)).toEqual(["valid"]);
  });

  it("does not return sensitive fields in preview rows", () => {
    const [row] = previewCompetitiveSelection([
      {
        ...player("a"),
        phone: "secret",
        email: "secret@example.test",
        clerkUserId: "user_123",
        rawRow: { secret: true },
      } as CompetitiveSelectionPlayer,
    ]);

    expect(Object.keys(row).sort()).toEqual([
      "mainRole",
      "manualEntrySource",
      "name",
      "nickname",
      "playerId",
      "rank",
      "rankPositionInRole",
      "rankScore",
      "rankStars",
      "selectionReason",
      "selectionStatus",
    ]);
  });

  it("accepts only explicit saved selection statuses", () => {
    expect(normalizeCompetitiveSelectionStatus("Selected")).toBe("Selected");
    expect(normalizeCompetitiveSelectionStatus("Waitlist")).toBe("Waitlist");
    expect(normalizeCompetitiveSelectionStatus("Needs Review")).toBe("Needs Review");
    expect(normalizeCompetitiveSelectionStatus("Eliminated")).toBe("Eliminated");
    expect(() => normalizeCompetitiveSelectionStatus("Ready")).toThrow(
      "Status seleksi tidak valid.",
    );
  });

  it("builds override patches without mutating player assignment fields", () => {
    const patch = getCompetitiveSelectionPatch({
      selectionStatus: "Selected",
      overrideReason: "Admin judgement",
      now: 1234,
    });

    expect(patch).toEqual({
      selectionStatus: "Selected",
      manualOverride: true,
      overrideReason: "Admin judgement",
      updatedAt: 1234,
    });
    expect(patch).not.toHaveProperty("status");
    expect(patch).not.toHaveProperty("teamName");
    expect(patch).not.toHaveProperty("assignedRole");
  });

  it("builds reset override patches without mutating player assignment fields", () => {
    const patch = getCompetitiveSelectionPatch({
      selectionStatus: "Waitlist",
      overrideReason: "",
      resetOverride: true,
      now: 5678,
    });

    expect(patch).toEqual({
      selectionStatus: "Waitlist",
      manualOverride: false,
      overrideReason: undefined,
      updatedAt: 5678,
    });
    expect(patch).not.toHaveProperty("status");
    expect(patch).not.toHaveProperty("teamName");
    expect(patch).not.toHaveProperty("assignedRole");
  });
});
