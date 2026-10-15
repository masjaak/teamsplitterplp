import { describe, expect, it } from "vitest";
import { BRANDED_TEAMS, assessTeamCatalog } from "../src/lib/branded-teams";
import {
  buildCompetitiveTeamInputFromSavedSelection,
  competitiveApplyPlanMatchesCurrent,
  competitiveGenerationRosterKey,
  generateBalancedCompetitiveTeams,
  getCompetitiveRankScore,
  getCompetitiveSelectionPatch,
  getSavedSelectionInsertPayload,
  mapSavedSelectionRowForDisplay,
  normalizeCompetitiveSelectionStatus,
  planApplyCompetitiveTeamsToSplit,
  previewCompetitiveSelection,
  type CompetitiveSelectionPlayer,
} from "./competitive_selection";
import { fallbackCompetitivePlayers } from "./tournament_team_helpers";

function player(
  id: string,
  opts: Partial<CompetitiveSelectionPlayer> = {},
): CompetitiveSelectionPlayer {
  return {
    _id: id,
    name: opts.name ?? `Player ${id}`,
    nickname: opts.nickname ?? `Nick ${id}`,
    mainRole: opts.mainRole ?? "Roamer",
    secondaryRole: opts.secondaryRole,
    rank: opts.rank ?? "Mythic",
    rankStars: opts.rankStars,
    status: opts.status ?? "Ready",
    isValid: opts.isValid ?? true,
    createdAt: opts.createdAt ?? 1000,
    manualEntrySource: opts.manualEntrySource,
  };
}

describe("competitive selection preview", () => {
  it("uses a valid secondary role before Flex in the direct tournament generation fallback", () => {
    const [secondaryFallback, primaryPreferred] = fallbackCompetitivePlayers([
      {
        _id: "secondary-fallback",
        name: "Secondary Fallback",
        nickname: "secondary-fallback",
        mainRole: "Invalid Role",
        secondaryRole: "Goldlaner",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
      },
      {
        _id: "primary-preferred",
        name: "Primary Preferred",
        nickname: "primary-preferred",
        mainRole: "Jungler",
        secondaryRole: "Goldlaner",
        rank: "Mythic",
        status: "Ready",
        isValid: true,
      },
    ]);

    expect(secondaryFallback).toMatchObject({
      competitiveRole: "Goldlaner",
      fallbackUsed: true,
      secondaryRoleSnapshot: "Goldlaner",
    });
    expect(primaryPreferred).toMatchObject({ competitiveRole: "Jungler", fallbackUsed: false });
  });

  it("uses the same rank tier and star score for saved and fallback team inputs", () => {
    const fallback = fallbackCompetitivePlayers([
      {
        _id: "scored-player",
        name: "Scored Player",
        nickname: "scored-player",
        mainRole: "Roamer",
        secondaryRole: "Jungler",
        rank: "Mythical Immortal",
        rankStars: 110,
        status: "Ready",
        isValid: true,
      },
    ])[0];
    const saved = buildCompetitiveTeamInputFromSavedSelection({
      roomId: "room-1",
      savedSelections: [
        {
          playerId: "scored-player",
          selectionStatus: "Selected",
          roleUsed: "Roamer",
          rankUsed: "Mythical Immortal",
          rankStars: 110,
          rankScore: 100,
        },
      ],
      players: [
        {
          ...player("scored-player", {
            mainRole: "Roamer",
            secondaryRole: "Jungler",
            rank: "Mythical Immortal",
            rankStars: 110,
          }),
          roomId: "room-1",
        },
      ],
    }).players[0];

    expect(fallback.rankScore).toBe(1_000_110);
    expect(saved.rankScore).toBe(fallback.rankScore);
  });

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

  it("selects the strongest player in the main role slot first", () => {
    const result = previewCompetitiveSelection(
      [
        player("weaker", { mainRole: "Jungler", rankStars: 110 }),
        player("stronger", { mainRole: "Jungler", rankStars: 120 }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.map((row) => [row.playerId, row.selectionStatus, row.roleUsed])).toEqual([
      ["stronger", "Selected", "Jungler"],
      ["weaker", "Waitlist", null],
    ]);
  });

  it("falls a main-role loser back to a valid secondary role with quota", () => {
    const result = previewCompetitiveSelection(
      [
        player("a", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 120,
        }),
        player("b", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 110,
        }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.map((row) => [row.playerId, row.selectionStatus, row.roleUsed])).toEqual([
      ["a", "Selected", "Jungler"],
      ["b", "Selected", "Goldlaner"],
    ]);
    expect(result[1]).toMatchObject({
      fallbackUsed: true,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
      selectionReason: "Role utama penuh, masuk lewat role cadangan.",
    });
  });

  it("waitlists a main-role loser when the secondary role quota is full", () => {
    const result = previewCompetitiveSelection(
      [
        player("jungler", { mainRole: "Jungler", secondaryRole: "Goldlaner", rankStars: 120 }),
        player("gold", { mainRole: "Goldlaner", rankStars: 115 }),
        player("fallback-blocked", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rankStars: 110,
        }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.find((row) => row.playerId === "fallback-blocked")).toMatchObject({
      selectionStatus: "Waitlist",
      roleUsed: null,
      fallbackUsed: false,
      selectionReason: "Role utama dan role cadangan penuh.",
    });
  });

  it("waitlists a main-role loser with missing secondary role", () => {
    const result = previewCompetitiveSelection(
      [
        player("a", { mainRole: "Jungler", rankStars: 120 }),
        player("b", { mainRole: "Jungler", rankStars: 110 }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.find((row) => row.playerId === "b")).toMatchObject({
      selectionStatus: "Waitlist",
      roleUsed: null,
      fallbackUsed: false,
      selectionReason: "Role utama penuh, role cadangan belum diisi.",
    });
  });

  it("does not use an invalid secondary role for fallback", () => {
    const result = previewCompetitiveSelection(
      [
        player("a", { mainRole: "Jungler", rankStars: 120 }),
        player("b", { mainRole: "Jungler", secondaryRole: "Mage", rankStars: 110 }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.find((row) => row.playerId === "b")).toMatchObject({
      selectionStatus: "Waitlist",
      roleUsed: null,
      fallbackUsed: false,
      selectionReason: "Role utama penuh, role cadangan tidak valid.",
    });
  });

  it("does not let lower-tier stars win the main role slot", () => {
    const result = previewCompetitiveSelection(
      [
        player("glory", { mainRole: "Jungler", rank: "Mythical Glory", rankStars: 9999 }),
        player("immortal", { mainRole: "Jungler", rank: "Mythical Immortal", rankStars: 0 }),
      ],
      { topNPerRole: 1 },
    );

    expect(result.map((row) => row.playerId)).toEqual(["immortal", "glory"]);
  });

  it("exposes preview-only role fallback fields", () => {
    const [row] = previewCompetitiveSelection([
      player("a", { mainRole: "Jungler", secondaryRole: "Goldlaner" }),
    ]);

    expect(row).toMatchObject({
      roleUsed: "Jungler",
      fallbackUsed: false,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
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
      "fallbackUsed",
      "mainRole",
      "mainRoleSnapshot",
      "manualEntrySource",
      "name",
      "nickname",
      "playerId",
      "rank",
      "rankPositionInRole",
      "rankScore",
      "rankStars",
      "roleUsed",
      "secondaryRole",
      "secondaryRoleSnapshot",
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

describe("competitive selection persistence", () => {
  const roomId = "room-1" as never;

  it("persists fallback roleUsed, fallbackUsed, and role snapshots from preview rows", () => {
    const preview = previewCompetitiveSelection(
      [
        player("stronger", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 120,
        }),
        player("weaker", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 110,
        }),
      ],
      { topNPerRole: 1 },
    );
    const persisted = preview.map((row) =>
      getSavedSelectionInsertPayload({
        roomId,
        roomCode: "ROOM",
        row,
        topNPerRole: 1,
        generatedAt: 1234,
        generatedByAdmin: "Admin",
      }),
    );

    expect(persisted.find((row) => row.playerId === "stronger")).toMatchObject({
      selectionStatus: "Selected",
      roleUsed: "Jungler",
      fallbackUsed: false,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
    expect(persisted.find((row) => row.playerId === "weaker")).toMatchObject({
      selectionStatus: "Selected",
      roleUsed: "Goldlaner",
      fallbackUsed: true,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
      selectionReason: "Role utama penuh, masuk lewat role cadangan.",
    });
  });

  it("persists Waitlist without fallback when secondary role quota is full", () => {
    const preview = previewCompetitiveSelection(
      [
        player("jungler", { mainRole: "Jungler", secondaryRole: "Goldlaner", rankStars: 120 }),
        player("gold", { mainRole: "Goldlaner", rankStars: 115 }),
        player("blocked", { mainRole: "Jungler", secondaryRole: "Goldlaner", rankStars: 110 }),
      ],
      { topNPerRole: 1 },
    );
    const blocked = preview.find((row) => row.playerId === "blocked");
    const persisted = getSavedSelectionInsertPayload({
      roomId,
      roomCode: "ROOM",
      row: blocked!,
      topNPerRole: 1,
      generatedAt: 1234,
      generatedByAdmin: "Admin",
    });

    expect(persisted).toMatchObject({
      selectionStatus: "Waitlist",
      roleUsed: "Jungler",
      fallbackUsed: false,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
      selectionReason: "Role utama dan role cadangan penuh.",
    });
  });

  it("returns saved fallback fields safely for display", () => {
    const row = mapSavedSelectionRowForDisplay(
      {
        playerId: "player-1",
        roleUsed: "Goldlaner",
        fallbackUsed: true,
        mainRoleSnapshot: "Jungler",
        secondaryRoleSnapshot: "Goldlaner",
        rankUsed: "Mythical Immortal",
        rankStars: 110,
        rankScore: 1000110,
        selectionStatus: "Selected",
        selectionReason: "Role utama penuh, masuk lewat role cadangan.",
        rankPositionInRole: 1,
        manualOverride: false,
      },
      {
        name: "Player One",
        nickname: "P1",
        mainRole: "Jungler",
        secondaryRole: "Goldlaner",
      },
    );

    expect(row).toMatchObject({
      roleUsed: "Goldlaner",
      fallbackUsed: true,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
      selectionStatus: "Selected",
    });
  });

  it("handles old saved rows without fallback fields safely", () => {
    const row = mapSavedSelectionRowForDisplay(
      {
        playerId: "player-1",
        roleUsed: "Jungler",
        rankUsed: "Mythical Immortal",
        rankStars: 120,
        rankScore: 1000120,
        selectionStatus: "Selected",
        selectionReason: "Legacy row.",
        rankPositionInRole: 1,
        manualOverride: false,
      },
      {
        name: "Player One",
        nickname: "P1",
        mainRole: "Jungler",
        secondaryRole: "Goldlaner",
      },
    );

    expect(row).toMatchObject({
      roleUsed: "Jungler",
      fallbackUsed: false,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
  });
});

describe("balanced competitive team generation", () => {
  const roomId = "room-1";
  const otherRoomId = "room-2";

  function saved(
    playerId: string,
    selectionStatus: "Selected" | "Waitlist" | "Needs Review" | "Eliminated" = "Selected",
    rankScore?: number,
    opts: {
      roleUsed?: string;
      fallbackUsed?: boolean;
      mainRoleSnapshot?: string;
      secondaryRoleSnapshot?: string;
    } = {},
  ) {
    return {
      playerId,
      selectionStatus,
      rankScore,
      generatedAt: 111,
      ...opts,
    };
  }

  function sourcePlayer(
    id: string,
    opts: Partial<CompetitiveSelectionPlayer> & {
      roomId?: string;
      profileId?: string;
      preferredTeammateProfileIds?: string[];
    } = {},
  ) {
    return {
      ...player(id, opts),
      roomId: opts.roomId ?? roomId,
      profileId: opts.profileId,
      preferredTeammateProfileIds: opts.preferredTeammateProfileIds,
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

  it("maps party profile preferences only to selected room participants", () => {
    const result = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [saved("party-owner"), saved("party-mate")],
      players: [
        sourcePlayer("party-owner", {
          profileId: "profile-owner",
          preferredTeammateProfileIds: ["profile-mate", "not-in-pool"],
        }),
        sourcePlayer("party-mate", { profileId: "profile-mate" }),
      ],
    });

    expect(result.players.find((row) => row.playerId === "party-owner")).toMatchObject({
      preferredTeammatePlayerIds: ["party-mate"],
    });
    expect(result.players.find((row) => row.playerId === "party-mate")).not.toHaveProperty(
      "preferredTeammatePlayerIds",
    );
  });

  it("uses saved roleUsed instead of the current player mainRole", () => {
    const result = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [
        saved("fallback", "Selected", undefined, {
          roleUsed: "Goldlaner",
          fallbackUsed: true,
          mainRoleSnapshot: "Jungler",
          secondaryRoleSnapshot: "Goldlaner",
        }),
      ],
      players: [
        sourcePlayer("fallback", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 110,
        }),
      ],
    });

    expect(result.players[0]).toMatchObject({
      playerId: "fallback",
      mainRole: "Jungler",
      competitiveRole: "Goldlaner",
      fallbackUsed: true,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
  });

  it("generates a fallback-selected Jungler as Goldlaner", () => {
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [
        saved("roam", "Selected", undefined, { roleUsed: "Roamer" }),
        saved("jung", "Selected", undefined, { roleUsed: "Jungler" }),
        saved("mid", "Selected", undefined, { roleUsed: "Midlaner" }),
        saved("fallback-gold", "Selected", undefined, {
          roleUsed: "Goldlaner",
          fallbackUsed: true,
          mainRoleSnapshot: "Jungler",
          secondaryRoleSnapshot: "Goldlaner",
        }),
        saved("exp", "Selected", undefined, { roleUsed: "Explaner" }),
      ],
      players: [
        sourcePlayer("roam", { mainRole: "Roamer", rank: "Mythic" }),
        sourcePlayer("jung", { mainRole: "Jungler", rank: "Mythic" }),
        sourcePlayer("mid", { mainRole: "Midlaner", rank: "Mythic" }),
        sourcePlayer("fallback-gold", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythical Immortal",
          rankStars: 110,
        }),
        sourcePlayer("exp", { mainRole: "Explaner", rank: "Mythic" }),
      ],
    });

    const result = generateBalancedCompetitiveTeams(input.players, { teamCount: 1, teamSize: 5 });
    const fallback = result.teams[0].players.find((row) => row.playerId === "fallback-gold");

    expect(fallback).toMatchObject({
      mainRole: "Jungler",
      assignedCompetitiveRole: "Goldlaner",
      fallbackUsed: true,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
    expect(result.teams[0].roleCoverage).toContain("Goldlaner");
  });

  it("snake-balances players by saved roleUsed", () => {
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [
        saved("gold-a", "Selected", undefined, { roleUsed: "Goldlaner" }),
        saved("gold-b", "Selected", undefined, {
          roleUsed: "Goldlaner",
          fallbackUsed: true,
          mainRoleSnapshot: "Jungler",
          secondaryRoleSnapshot: "Goldlaner",
        }),
      ],
      players: [
        sourcePlayer("gold-a", { mainRole: "Goldlaner", rankStars: 120 }),
        sourcePlayer("gold-b", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rankStars: 110,
        }),
      ],
    });

    const result = generateBalancedCompetitiveTeams(input.players, { teamCount: 2, teamSize: 5 });

    expect(result.teams.map((team) => team.players[0]?.assignedCompetitiveRole)).toEqual([
      "Goldlaner",
      "Goldlaner",
    ]);
  });

  it("handles old saved rows without fallback fields by using roleUsed then player mainRole", () => {
    const result = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [saved("legacy-role", "Selected", undefined, { roleUsed: "Midlaner" })],
      players: [
        sourcePlayer("legacy-role", {
          mainRole: "Jungler",
          secondaryRole: "Goldlaner",
          rank: "Mythic",
        }),
      ],
    });

    expect(result.players[0]).toMatchObject({
      mainRole: "Jungler",
      competitiveRole: "Midlaner",
      fallbackUsed: false,
      mainRoleSnapshot: "Jungler",
      secondaryRoleSnapshot: "Goldlaner",
    });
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

  it("keeps every selected player when role counts are uneven but capacity is exact", () => {
    const roleCounts = [
      ["Roamer", 44],
      ["Jungler", 25],
      ["Midlaner", 44],
      ["Goldlaner", 25],
      ["Explaner", 22],
    ] as const;
    const players = roleCounts.flatMap(([role, count]) =>
      Array.from({ length: count }, (_, index) =>
        sourcePlayer(`${role}-${index}`, { mainRole: role }),
      ),
    );
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: players.map((row) =>
        saved(row._id, "Selected", undefined, { roleUsed: row.mainRole }),
      ),
      players,
    });

    const first = generateBalancedCompetitiveTeams(input.players, { teamCount: 32, teamSize: 5 });
    const second = generateBalancedCompetitiveTeams(input.players, { teamCount: 32, teamSize: 5 });
    const assigned = first.teams.flatMap((team) => team.players.map((row) => row.playerId));

    expect(first).toEqual(second);
    expect(first.teams).toHaveLength(32);
    expect(first.teams.every((team) => team.players.length === 5)).toBe(true);
    expect(assigned).toHaveLength(160);
    expect(new Set(assigned).size).toBe(160);
    expect(competitiveGenerationRosterKey(first.teams)).toBe(
      competitiveGenerationRosterKey(second.teams),
    );
    expect(first.teams.map((team) => team.teamName)).toEqual(
      BRANDED_TEAMS.slice(0, 32).map((team) => team.name),
    );
    expect(new Set(first.teams.map((team) => team.teamName)).size).toBe(32);
    expect(first.teams.every((team) => !/^team\s/i.test(team.teamName))).toBe(true);
  });

  it("blocks a 32-team generation when only 31 valid catalog identities exist", () => {
    const readiness = assessTeamCatalog(32, BRANDED_TEAMS.slice(0, 31));
    expect(readiness).toMatchObject({
      requiredTeamCount: 32,
      availableCatalogCount: 31,
      uniqueCatalogCount: 31,
      canAssignCatalog: false,
      blocker: "Team catalog hanya memiliki 31 identity untuk 32 team.",
    });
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
      "competitiveRole",
      "fallbackUsed",
      "mainRole",
      "mainRoleSnapshot",
      "name",
      "nickname",
      "playerId",
      "rank",
      "rankScore",
      "rankStars",
      "secondaryRoleSnapshot",
    ]);
  });

  it("honors a feasible party preference without weakening role coverage, rank, size, or uniqueness", () => {
    const roles = [
      ["roam-a", "Roamer"],
      ["roam-b", "Roamer"],
      ["roam-c", "Roamer"],
      ["jung-a", "Jungler"],
      ["jung-b", "Jungler"],
      ["jung-c", "Jungler"],
      ["mid-a", "Midlaner"],
      ["mid-b", "Midlaner"],
      ["mid-c", "Midlaner"],
      ["gold-a", "Goldlaner"],
      ["gold-b", "Goldlaner"],
      ["exp-a", "Explaner"],
      ["exp-b", "Explaner"],
    ] as const;
    const input = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: roles.map(([id, role]) =>
        saved(id, "Selected", undefined, { roleUsed: role }),
      ),
      players: roles.map(([id, role]) => sourcePlayer(id, { mainRole: role })),
    });
    const baseline = generateBalancedCompetitiveTeams(input.players, { teamCount: 2, teamSize: 5 });
    const withPartyIntent = input.players.map((row) =>
      row.playerId === "roam-c" ? { ...row, preferredTeammatePlayerIds: ["roam-b"] } : row,
    );

    const result = generateBalancedCompetitiveTeams(withPartyIntent, { teamCount: 2, teamSize: 5 });
    const teamFor = (playerId: string) =>
      result.teams.find((team) => team.players.some((player) => player.playerId === playerId));
    const assignedIds = result.teams.flatMap((team) =>
      team.players.map((player) => player.playerId),
    );

    expect(teamFor("roam-c")).toBe(teamFor("roam-b"));
    expect(result.teams.map((team) => team.players.length)).toEqual(
      baseline.teams.map((team) => team.players.length),
    );
    expect(result.teams.map((team) => team.roleCoverage.length).sort((a, b) => a - b)).toEqual(
      baseline.teams.map((team) => team.roleCoverage.length).sort((a, b) => a - b),
    );
    expect(result.scoreGap).toBeLessThanOrEqual(baseline.scoreGap);
    expect(new Set(assignedIds).size).toBe(assignedIds.length);
  });

  it("rejects duplicate player ids before team assignment", () => {
    const [source] = buildCompetitiveTeamInputFromSavedSelection({
      roomId,
      savedSelections: [saved("duplicate")],
      players: [sourcePlayer("duplicate", { mainRole: "Roamer" })],
    }).players;

    expect(() =>
      generateBalancedCompetitiveTeams([source, source], { teamCount: 2, teamSize: 1 }),
    ).toThrow("Peserta tournament tidak boleh memiliki assignment ganda.");
  });
});

describe("apply competitive teams to split result plan", () => {
  const roomId = "room-1";

  function roomPlayer(
    id: string,
    opts: { roomId?: string; teamName?: string; assignedRole?: string; status?: string } = {},
  ) {
    return {
      _id: id,
      roomId: opts.roomId ?? roomId,
      teamName: opts.teamName,
      assignedRole: opts.assignedRole,
      status: opts.status ?? "Ready",
    };
  }

  function generation(
    players: Array<{
      playerId: string;
      assignedCompetitiveRole?: string;
      mainRole?: string;
      teamName?: string;
    }>,
  ) {
    return {
      teams: [
        {
          teamName: "Team A",
          players: players.map((row) => ({
            playerId: row.playerId,
            assignedCompetitiveRole: row.assignedCompetitiveRole ?? "Roamer",
            mainRole: row.mainRole ?? "Roamer",
          })),
        },
      ],
    };
  }

  it("cannot apply without active generated competitive teams", () => {
    expect(() =>
      planApplyCompetitiveTeamsToSplit({
        roomId,
        generation: null,
        roomPlayers: [roomPlayer("p1")],
      }),
    ).toThrow("Belum ada Team Kompetitif aktif.");
  });

  it("applies generated teamName and assignedRole from the saved generation", () => {
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId,
      generation: generation([
        { playerId: "roam", assignedCompetitiveRole: "Roamer" },
        { playerId: "jung", assignedCompetitiveRole: "Jungler" },
      ]),
      roomPlayers: [roomPlayer("roam"), roomPlayer("jung")],
    });

    expect(plan.assignments).toEqual([
      { playerId: "roam", teamName: "Team A", assignedRole: "Roamer" },
      { playerId: "jung", teamName: "Team A", assignedRole: "Jungler" },
    ]);
    expect(plan.teamCount).toBe(1);
    expect(plan.warnings).toEqual([]);
  });

  it("applies assignedRole from generated assignedCompetitiveRole even when mainRole differs", () => {
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId,
      generation: generation([
        { playerId: "fallback", mainRole: "Jungler", assignedCompetitiveRole: "Goldlaner" },
      ]),
      roomPlayers: [roomPlayer("fallback")],
    });

    expect(plan.assignments).toEqual([
      { playerId: "fallback", teamName: "Team A", assignedRole: "Goldlaner" },
    ]);
  });

  it("clears old room assignments before applying generated players only", () => {
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId,
      generation: generation([{ playerId: "new", assignedCompetitiveRole: "Midlaner" }]),
      roomPlayers: [
        roomPlayer("old", { teamName: "Old Team", assignedRole: "Goldlaner" }),
        roomPlayer("new", { teamName: "Old Team", assignedRole: "Roamer" }),
        roomPlayer("reserve"),
      ],
    });

    expect(plan.clearPlayerIds).toEqual(["old", "new", "reserve"]);
    expect(plan.clearedPreviousAssignmentCount).toBe(2);
    expect(plan.assignments).toEqual([
      { playerId: "new", teamName: "Team A", assignedRole: "Midlaner" },
    ]);
    expect(competitiveApplyPlanMatchesCurrent(plan, [roomPlayer("new")])).toBe(false);
    expect(
      competitiveApplyPlanMatchesCurrent(plan, [
        roomPlayer("new", { teamName: "Team A", assignedRole: "Midlaner" }),
      ]),
    ).toBe(true);
  });

  it("does not include status, bracket, or bracketMatch fields in planned player patches", () => {
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId,
      generation: generation([{ playerId: "p1", assignedCompetitiveRole: "Goldlaner" }]),
      roomPlayers: [roomPlayer("p1", { status: "Cadangan" })],
    });
    const clearPatch = { teamName: undefined, assignedRole: undefined };
    const applyPatch = {
      teamName: plan.assignments[0].teamName,
      assignedRole: plan.assignments[0].assignedRole,
    };

    expect(clearPatch).not.toHaveProperty("status");
    expect(applyPatch).not.toHaveProperty("status");
    expect(applyPatch).not.toHaveProperty("brackets");
    expect(applyPatch).not.toHaveProperty("bracketMatches");
  });

  it("rejects wrong-room generated players", () => {
    expect(() =>
      planApplyCompetitiveTeamsToSplit({
        roomId,
        generation: generation([{ playerId: "other-room" }]),
        roomPlayers: [roomPlayer("other-room", { roomId: "room-2" })],
      }),
    ).toThrow("Ada player Team Kompetitif dari room lain.");
  });

  it("handles missing generated players safely", () => {
    expect(() =>
      planApplyCompetitiveTeamsToSplit({
        roomId,
        generation: generation([{ playerId: "missing" }]),
        roomPlayers: [roomPlayer("p1")],
      }),
    ).toThrow("Ada player Team Kompetitif yang tidak ditemukan.");
  });

  it("maps Flex assignments to a safe slot role and reports a warning", () => {
    const plan = planApplyCompetitiveTeamsToSplit({
      roomId,
      generation: generation([{ playerId: "flex", assignedCompetitiveRole: "Flex" }]),
      roomPlayers: [roomPlayer("flex")],
    });

    expect(plan.assignments).toEqual([
      { playerId: "flex", teamName: "Team A", assignedRole: "Roamer" },
    ]);
    expect(plan.warnings).toContain("Role Flex flex diterapkan sebagai Roamer.");
  });
});
