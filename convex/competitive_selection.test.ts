import { describe, expect, it } from "vitest";
import {
  buildCompetitiveTeamInputFromSavedSelection,
  generateBalancedCompetitiveTeams,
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

describe("balanced competitive team generation", () => {
  const roomId = "room-1";
  const otherRoomId = "room-2";

  function saved(
    playerId: string,
    selectionStatus: "Selected" | "Waitlist" | "Needs Review" | "Eliminated" = "Selected",
    rankScore?: number,
  ) {
    return {
      playerId,
      selectionStatus,
      rankScore,
      generatedAt: 111,
    };
  }

  function sourcePlayer(
    id: string,
    opts: Partial<CompetitiveSelectionPlayer> & { roomId?: string } = {},
  ) {
    return {
      ...player(id, opts),
      roomId: opts.roomId ?? roomId,
    };
  }

  function fullPool() {
    return [
      sourcePlayer("roam-1", { mainRole: "Roamer", rank: "Mythical Immortal", rankStars: 200 }),
      sourcePlayer("roam-2", { mainRole: "Roamer", rank: "Mythical Glory", rankStars: 100 }),
      sourcePlayer("jung-1", { mainRole: "Jungler", rank: "Mythical Immortal", rankStars: 150 }),
      sourcePlayer("jung-2", { mainRole: "Jungler", rank: "Mythical Glory", rankStars: 90 }),
      sourcePlayer("mid-1", { mainRole: "Midlaner", rank: "Mythical Glory", rankStars: 80 }),
      sourcePlayer("mid-2", { mainRole: "Midlaner", rank: "Mythic", rankStars: 25 }),
      sourcePlayer("gold-1", { mainRole: "Goldlaner", rank: "Mythical Glory", rankStars: 70 }),
      sourcePlayer("gold-2", { mainRole: "Goldlaner", rank: "Legend" }),
      sourcePlayer("exp-1", { mainRole: "Explaner", rank: "Mythical Honor", rankStars: 50 }),
      sourcePlayer("exp-2", { mainRole: "Explaner", rank: "Epic" }),
    ];
  }

  it("uses saved Selected rows as source of truth and filters unsafe rows", () => {
    const players = [
      sourcePlayer("selected"),
      sourcePlayer("waitlist"),
      sourcePlayer("needs-review"),
      sourcePlayer("invalid", { isValid: false }),
      sourcePlayer("wrong-room", { roomId: otherRoomId }),
    ];

    const result = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [
        saved("selected"),
        saved("waitlist", "Waitlist"),
        saved("needs-review", "Needs Review"),
        saved("invalid"),
        saved("wrong-room"),
        saved("missing-player"),
      ],
      players,
    });

    expect(result.players.map((row) => row.playerId)).toEqual(["selected"]);
    expect(result.warnings).toContain("Waitlist tidak dipakai untuk generate team kompetitif.");
    expect(result.warnings).toContain("Needs Review tidak dipakai untuk generate team kompetitif.");
  });

  it("throws when there are no saved Selected rows", () => {
    expect(() =>
      generateBalancedCompetitiveTeams([], {
        teamCount: 2,
        teamSize: 5,
      }),
    ).toThrow("Belum ada pemain Selected tersimpan.");
  });

  it("splits selected players across teams without stacking strongest players", () => {
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: fullPool().map((row) => saved(row._id)),
      players: fullPool(),
    });

    const result = generateBalancedCompetitiveTeams(input.players, { teamCount: 2, teamSize: 5 });

    expect(result.teams).toHaveLength(2);
    expect(result.teams.every((team) => team.players.length === 5)).toBe(true);
    expect(result.teams[0].players.map((row) => row.assignedCompetitiveRole)).toEqual([
      "Roamer",
      "Jungler",
      "Midlaner",
      "Goldlaner",
      "Explaner",
    ]);
    expect(result.teams[1].players.map((row) => row.assignedCompetitiveRole)).toEqual([
      "Roamer",
      "Jungler",
      "Midlaner",
      "Goldlaner",
      "Explaner",
    ]);
    expect(result.teams[0].players.some((row) => row.playerId === "roam-1")).toBe(true);
    expect(result.teams[1].players.some((row) => row.playerId === "jung-1")).toBe(true);
    expect(result.scoreGap).toBeGreaterThanOrEqual(0);
  });

  it("uses Flex to fill missing core slots and reports warnings", () => {
    const input = [
      sourcePlayer("roam", { mainRole: "Roamer", rank: "Mythic" }),
      sourcePlayer("jung", { mainRole: "Jungler", rank: "Mythic" }),
      sourcePlayer("mid", { mainRole: "Midlaner", rank: "Mythic" }),
      sourcePlayer("gold", { mainRole: "Goldlaner", rank: "Mythic" }),
      sourcePlayer("flex", { mainRole: "Flex", rank: "Mythical Glory", rankStars: 20 }),
    ];
    const selected = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: input.map((row) => saved(row._id)),
      players: input,
    });

    const result = generateBalancedCompetitiveTeams(selected.players, {
      teamCount: 1,
      teamSize: 5,
    });

    expect(result.teams[0].players.map((row) => row.playerId)).toContain("flex");
    expect(
      result.teams[0].players.find((row) => row.playerId === "flex")?.assignedCompetitiveRole,
    ).toBe("Explaner");
    expect(result.warnings).toContain("Ada Flex yang dipakai untuk mengisi slot kosong.");
    expect(result.warnings).toContain("Explaner kurang.");
  });

  it("is deterministic and returns only safe display fields", () => {
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: fullPool().map((row) => saved(row._id)),
      players: fullPool(),
    });

    const a = generateBalancedCompetitiveTeams(input.players, { teamCount: 2, teamSize: 5 });
    const b = generateBalancedCompetitiveTeams(input.players, { teamCount: 2, teamSize: 5 });

    expect(a).toEqual(b);
    expect(Object.keys(a.teams[0].players[0]).sort()).toEqual([
      "assignedCompetitiveRole",
      "mainRole",
      "name",
      "nickname",
      "playerId",
      "rank",
      "rankScore",
      "rankStars",
    ]);
  });
});
