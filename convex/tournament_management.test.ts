import { describe, expect, it } from "vitest";
import {
  buildStagePreview,
  createPresetStages,
  decideStageApply,
  isStageEditable,
  orderQualifierIds,
  rankRoundRobin,
  resolveQualifierSlots,
  resolveTournamentTeamReadiness,
  suggestParticipantMode,
  tournamentTransition,
  validateParticipantSources,
  validateStagePlan,
  normalizeStageConfig,
  type TournamentParticipantInput,
} from "./tournament_management_core";

const participants = (count: number): TournamentParticipantInput[] =>
  Array.from({ length: count }, (_, index) => ({
    id: `p${index + 1}`,
    displayName: `Player ${index + 1}`,
    seed: index + 1,
  }));

describe("tournament participant identity", () => {
  it("supports individual and team sources without inventing teams for 1v1", () => {
    expect(
      validateParticipantSources("individual", [
        { id: "tp1", displayName: "Alpha", sourcePlayerId: "player-1" },
      ]),
    ).toEqual({ ok: true });
    expect(
      validateParticipantSources("team", [
        { id: "tp2", displayName: "PLP Alpha", sourceTeamName: "PLP Alpha" },
      ]),
    ).toEqual({ ok: true });
  });

  it("rejects duplicate source identities", () => {
    expect(
      validateParticipantSources("individual", [
        { id: "tp1", displayName: "Alpha", sourcePlayerId: "player-1" },
        { id: "tp2", displayName: "Alpha again", sourcePlayerId: "player-1" },
      ]),
    ).toMatchObject({ ok: false });
  });
});

describe("tournament stage data contract", () => {
  it("normalizes a legacy empty stage config before Format & Bracket reads it", () => {
    expect(normalizeStageConfig(null)).toMatchObject({
      groupCount: 1,
      bestOf: 1,
      pointsWin: 3,
      pointsLoss: 0,
    });
  });
});

describe("team roster readiness", () => {
  const player = (id: string, teamName: string, overrides = {}) => ({
    id,
    isValid: true,
    status: "Ready",
    teamName,
    ...overrides,
  });

  it("accepts complete selected rosters and uses active teamName over registration source", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 2,
      selectedTeams: [
        { id: "team-a", sourceTeamName: "Generated A" },
        { id: "team-b", sourceTeamName: "Registered B" },
      ],
      roomPlayers: [
        player("a1", "Generated A", { registeredTeamName: "Old A" }),
        player("a2", "Generated A"),
        player("b1", "Registered B"),
        player("b2", "Registered B"),
      ],
    });

    expect(result).toMatchObject({
      canGenerateBracket: true,
      completeTeamCount: 2,
      incompleteTeamCount: 0,
      unassignedEligibleCount: 0,
      assignedUniqueParticipantCount: 4,
    });
  });

  it("blocks an incomplete roster and preserves the missing-slot evidence", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 5,
      selectedTeams: [
        { id: "team-a", sourceTeamName: "Team A" },
        { id: "team-b", sourceTeamName: "Team B" },
      ],
      roomPlayers: [
        ...Array.from({ length: 4 }, (_, index) => player(`a${index}`, "Team A")),
        ...Array.from({ length: 5 }, (_, index) => player(`b${index}`, "Team B")),
      ],
    });

    expect(result).toMatchObject({
      canGenerateBracket: false,
      completeTeamCount: 1,
      incompleteTeamCount: 1,
      missingMemberSlots: 1,
    });
    expect(result.blockers).toContain("Team Team A berisi 4/5 member.");
  });

  it("blocks duplicate canonical identities and unassigned eligible players", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 2,
      selectedTeams: [
        { id: "team-a", sourceTeamName: "Team A" },
        { id: "team-b", sourceTeamName: "Team B" },
      ],
      roomPlayers: [
        player("a1", "Team A", { identityKey: "profile-1" }),
        player("a1-copy", "Team B", { identityKey: "profile-1" }),
        player("b2", "Team B"),
        player("unassigned", ""),
      ],
    });

    expect(result.canGenerateBracket).toBe(false);
    expect(result.duplicateAssignmentCount).toBe(1);
    expect(result.unassignedEligibleCount).toBe(1);
    expect(result.blockers).toEqual(
      expect.arrayContaining([
        "Satu participant tidak boleh berada di lebih dari satu team.",
        "1 peserta eligible belum memiliki team.",
      ]),
    );
  });

  it("reconciles eligible members assigned to an unselected legacy team", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 2,
      selectedTeams: [
        { id: "team-a", sourceTeamName: "Team A" },
        { id: "team-b", sourceTeamName: "Team B" },
      ],
      roomPlayers: [
        player("a1", "Team A"),
        player("a2", "Team A"),
        player("b1", "Team B"),
        player("legacy", "Old Team"),
      ],
    });

    expect(result).toMatchObject({
      canGenerateBracket: false,
      eligibleParticipantCount: 4,
      assignedUniqueParticipantCount: 3,
      unassignedEligibleCount: 1,
      staleAssignmentCount: 1,
      expectedCompleteTeamCount: 2,
    });
    expect(result.assignedUniqueParticipantCount + result.unassignedEligibleCount).toBe(
      result.eligibleParticipantCount,
    );
  });

  it("surfaces remainder and invalid-member arithmetic without storing raw identities", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 2,
      selectedTeams: [
        { id: "team-a", sourceTeamName: "Team A" },
        { id: "team-b", sourceTeamName: "Team B" },
      ],
      roomPlayers: [
        player("a1", "Team A", { identityKey: "profile:secret-1" }),
        player("a2", "Team A"),
        player("b1", "Team B"),
        player("b2", "Team B", { isValid: false }),
        player("remainder", ""),
      ],
    });

    expect(result).toMatchObject({
      canGenerateBracket: false,
      eligibleParticipantCount: 4,
      assignedUniqueParticipantCount: 3,
      unassignedEligibleCount: 1,
      expectedCompleteTeamCount: 2,
      remainderParticipantCount: 0,
      invalidMemberCount: 1,
      completeRosterMemberCount: 2,
      incompleteRosterMemberCount: 1,
    });
    expect(result.rosterFingerprint).not.toContain("profile:secret-1");
  });

  it("accepts a valid non-power-of-two team population", () => {
    const result = resolveTournamentTeamReadiness({
      requiredTeamSize: 2,
      selectedTeams: ["A", "B", "C"].map((name) => ({
        id: `team-${name.toLowerCase()}`,
        sourceTeamName: `Team ${name}`,
      })),
      roomPlayers: ["A", "B", "C"].flatMap((name) => [
        player(`${name}1`, `Team ${name}`),
        player(`${name}2`, `Team ${name}`),
      ]),
    });

    expect(result).toMatchObject({
      canGenerateBracket: true,
      expectedCompleteTeamCount: 3,
      completeTeamCount: 3,
      remainderParticipantCount: 0,
    });
  });
});

describe("format preset stage plans", () => {
  it.each([
    ["single_elimination", ["single_elimination"]],
    ["double_elimination", ["double_elimination"]],
    ["round_robin", ["round_robin"]],
    ["round_robin_to_single", ["round_robin", "single_elimination"]],
    ["round_robin_to_double", ["round_robin", "double_elimination"]],
    ["group_to_single", ["round_robin", "single_elimination"]],
    ["group_to_double", ["round_robin", "double_elimination"]],
  ] as const)("%s creates the expected ordered stages", (preset, expected) => {
    expect(createPresetStages(preset).map((stage) => stage.type)).toEqual(expected);
  });

  it("locks Grand Final Reset into every newly planned Double Elimination stage", () => {
    expect(createPresetStages("double_elimination")[0].config.grandFinalReset).toBe(true);
    expect(createPresetStages("round_robin_to_double")[1].config.grandFinalReset).toBe(true);
    expect(createPresetStages("group_to_double")[1].config.grandFinalReset).toBe(true);
    expect(createPresetStages("single_elimination")[0].config.grandFinalReset).toBeUndefined();
  });

  it("keeps participant, group, and qualifier counts configurable", () => {
    const stages = createPresetStages("round_robin_to_double", {
      groupCount: 3,
      topN: 5,
    });
    expect(stages[0]).toMatchObject({
      type: "round_robin",
      config: { groupCount: 3, advancement: { topN: 5 } },
    });
    expect(validateStagePlan(stages, 17)).toEqual({ ok: true });
  });

  it("builds the connected two-stage preset as balanced groups by default", () => {
    const stages = createPresetStages("round_robin_to_single");
    const preview = buildStagePreview(stages[0], participants(16));

    expect(stages[0].config.balanced).toBe(true);
    expect(preview.groups.map((group) => group.participantIds.length)).toEqual([8, 8]);
    expect(preview.matches).toHaveLength(56);
    for (const group of preview.groups) {
      const groupMatches = preview.matches.filter((match) => match.group === group.name);
      expect(new Set(groupMatches.map((match) => match.round)).size).toBe(7);
      expect(
        [...new Set(groupMatches.map((match) => match.round))].map(
          (round) => groupMatches.filter((match) => match.round === round).length,
        ),
      ).toEqual([4, 4, 4, 4, 4, 4, 4]);
    }
    expect(
      preview.groups.every((group) => {
        const ids = new Set(group.participantIds);
        return preview.matches
          .filter((match) => match.group === group.name)
          .every((match) => ids.has(match.participantAId!) && ids.has(match.participantBId!));
      }),
    ).toBe(true);
  });

  it("resolves balanced qualifier slots for an uneven three-group Final 8", () => {
    const stages = createPresetStages("round_robin_to_single", {
      finalStageSize: 8,
    });

    expect(stages[0].config.advancement?.finalStageSize).toBe(8);
    expect(resolveQualifierSlots([6, 6, 5], 8)).toEqual([3, 3, 2]);
    expect(validateStagePlan(stages, 17)).toEqual({ ok: true });
  });

  it("rejects a hybrid plan that advances fewer than four participants into double elimination", () => {
    const stages = createPresetStages("round_robin_to_double", { groupCount: 1, topN: 2 });
    expect(validateStagePlan(stages, 12)).toMatchObject({
      ok: false,
      reason: expect.stringMatching(/minimal 4/i),
    });
  });
});

describe("stage preview is deterministic and non-mutating", () => {
  it("builds each round-robin pair once", () => {
    const stage = createPresetStages("round_robin")[0];
    const input = participants(5);
    const before = structuredClone(input);
    const preview = buildStagePreview(stage, input);

    expect(preview.matches).toHaveLength(10);
    expect(
      new Set(
        preview.matches.map((match) =>
          [match.participantAId, match.participantBId].sort().join(":"),
        ),
      ).size,
    ).toBe(10);
    expect(input).toEqual(before);
  });

  it("supports non-power-of-two single elimination with deterministic BYEs", () => {
    const stage = createPresetStages("single_elimination")[0];
    const first = buildStagePreview(stage, participants(6));
    const second = buildStagePreview(stage, participants(6));

    expect(first.bracketSize).toBe(8);
    expect(first.byeCount).toBe(2);
    expect(second).toEqual(first);
  });

  it("optionally wires a single-elimination third-place match from semifinal losers", () => {
    const stage = createPresetStages("single_elimination")[0];
    stage.config.thirdPlace = true;
    stage.config.finalBestOf = 5;
    const preview = buildStagePreview(stage, participants(8));
    const thirdPlace = preview.matches.find((match) => match.section === "third_place");
    const semifinals = preview.matches.filter(
      (match) => match.round === 2 && match.section !== "third_place",
    );

    expect(thirdPlace).toBeDefined();
    expect(semifinals.map((match) => match.loserNextMatchKey)).toEqual([
      thirdPlace?.key,
      thirdPlace?.key,
    ]);
  });

  it("supports non-power-of-two double elimination without losing or duplicating participants", () => {
    const stage = createPresetStages("double_elimination")[0];
    const input = participants(6);
    const preview = buildStagePreview(stage, input);
    const openingIds = preview.matches
      .filter((match) => match.section === "winner" && match.round === 1)
      .flatMap((match) => [match.participantAId, match.participantBId])
      .filter(Boolean);

    expect(preview.bracketSize).toBe(8);
    expect(preview.byeCount).toBe(2);
    expect(new Set(openingIds)).toEqual(new Set(input.map((participant) => participant.id)));
  });

  it("adds a conditional reset node after Grand Final 1 and routes both finalists into it", () => {
    const stage = createPresetStages("double_elimination")[0];
    stage.config.finalBestOf = 3;
    const preview = buildStagePreview(stage, participants(4));
    const final = preview.matches.find(
      (match) => match.section === "grand_final" && match.round === 1,
    );
    const reset = preview.matches.find((match) => match.isGrandFinalReset);

    expect(preview.matches).toHaveLength(7);
    expect(reset).toMatchObject({
      isGrandFinalReset: true,
      section: "grand_final",
      round: 2,
      status: "conditional",
    });
    expect(final).toMatchObject({
      nextMatchKey: reset?.key,
      nextSlot: "A",
      loserNextMatchKey: reset?.key,
      loserNextSlot: "B",
    });
  });

  it("distributes grouped Round Robin participants exactly once", () => {
    const stage = createPresetStages("group_to_double", { groupCount: 3, topN: 2 })[0];
    const preview = buildStagePreview(stage, participants(11));
    const grouped = preview.groups.flatMap((group) => group.participantIds);

    expect(new Set(grouped).size).toBe(11);
    expect(grouped).toHaveLength(11);
    expect(preview.groups.map((group) => group.participantIds.length).sort()).toEqual([3, 4, 4]);
  });

  it("supports the 32-team eight-group shape and never pairs across groups", () => {
    const stage = createPresetStages("group_to_single", { groupCount: 8, topN: 2 })[0];
    const preview = buildStagePreview(stage, participants(32));

    expect(preview.groups.map((group) => group.name)).toEqual([
      "A",
      "B",
      "C",
      "D",
      "E",
      "F",
      "G",
      "H",
    ]);
    expect(preview.groups.map((group) => group.participantIds.length)).toEqual([
      4, 4, 4, 4, 4, 4, 4, 4,
    ]);
    expect(preview.matches).toHaveLength(48);
    const groupByParticipant = new Map(
      preview.groups.flatMap((group) =>
        group.participantIds.map((participantId) => [participantId, group.name] as const),
      ),
    );
    expect(
      preview.matches.every(
        (match) =>
          groupByParticipant.get(match.participantAId!) ===
          groupByParticipant.get(match.participantBId!),
      ),
    ).toBe(true);
  });

  it("keeps one-group mode available for a 32-team round robin", () => {
    const stage = createPresetStages("round_robin", { groupCount: 1 });
    expect(buildStagePreview(stage[0], participants(32)).matches).toHaveLength(496);
  });

  it("uses independent balanced groups for a default multi-group Round Robin", () => {
    const stage = createPresetStages("round_robin")[0];
    const preview = buildStagePreview(stage, participants(17));

    expect(preview.groups.map((group) => group.participantIds.length)).toEqual([6, 6, 5]);
    expect(preview.matches).toHaveLength(40);
    expect(
      preview.matches.every((match) => {
        const owner = preview.groups.find((group) => group.name === match.group);
        return (
          owner?.participantIds.includes(match.participantAId!) &&
          owner.participantIds.includes(match.participantBId!)
        );
      }),
    ).toBe(true);
  });

  it.each([
    [8, [8]],
    [9, [5, 4]],
    [10, [5, 5]],
    [15, [8, 7]],
    [16, [8, 8]],
    [17, [6, 6, 5]],
    [18, [6, 6, 6]],
    [20, [7, 7, 6]],
    [24, [8, 8, 8]],
    [25, [7, 6, 6, 6]],
    [32, [8, 8, 8, 8]],
  ] as const)("keeps canonical group distribution for %i teams", (count, sizes) => {
    const preview = buildStagePreview(createPresetStages("round_robin")[0], participants(count));
    expect(preview.groups.map((group) => group.participantIds.length)).toEqual(sizes);
  });

  it("honors valid persisted group assignments instead of reshuffling them", () => {
    const stage = createPresetStages("group_to_single", { groupCount: 2, topN: 1 })[0];
    const input = participants(4).map((participant, index) => ({
      ...participant,
      group: index % 2 === 0 ? "B" : "A",
    }));
    const preview = buildStagePreview(stage, input);

    expect(preview.groups).toEqual([
      { name: "A", participantIds: ["p2", "p4"] },
      { name: "B", participantIds: ["p1", "p3"] },
    ]);
  });
});

describe("preview/apply lifecycle guards", () => {
  it("accepts a fresh matching preview", () => {
    expect(
      decideStageApply({
        tournamentRevision: 4,
        expectedRevision: 4,
        stageStatus: "configured",
        appliedRevision: undefined,
        storedPreviewToken: undefined,
        inputPreviewToken: "preview-4",
        recomputedPreviewToken: "preview-4",
        existingMatchCount: 0,
      }),
    ).toEqual({ action: "apply" });
  });

  it("rejects a stale revision before any match write", () => {
    expect(
      decideStageApply({
        tournamentRevision: 5,
        expectedRevision: 4,
        stageStatus: "configured",
        appliedRevision: undefined,
        storedPreviewToken: undefined,
        inputPreviewToken: "preview-4",
        recomputedPreviewToken: "preview-5",
        existingMatchCount: 0,
      }),
    ).toMatchObject({ action: "reject", reason: expect.stringMatching(/stale/i) });
  });

  it("returns idempotent for the same applied revision and token", () => {
    expect(
      decideStageApply({
        tournamentRevision: 4,
        expectedRevision: 4,
        stageStatus: "ready",
        appliedRevision: 4,
        storedPreviewToken: "preview-4",
        inputPreviewToken: "preview-4",
        recomputedPreviewToken: "preview-4",
        existingMatchCount: 12,
      }),
    ).toEqual({ action: "idempotent" });
  });

  it.each(["active", "completed", "locked"] as const)("keeps %s stages immutable", (status) => {
    expect(isStageEditable(status, 0)).toBe(false);
  });
});

describe("compatibility-first migration suggestion", () => {
  it("suggests team only when existing team identities are detected", () => {
    expect(suggestParticipantMode({ detectedTeamCount: 4 })).toBe("team");
    expect(suggestParticipantMode({ detectedTeamCount: 0 })).toBe("individual");
  });
});

describe("round-robin standings and advancement", () => {
  it("orders grouped qualifiers by standings rank or snake seeding", () => {
    const standings = [
      { participantId: "a1", group: "A", rank: 1 },
      { participantId: "a2", group: "A", rank: 2 },
      { participantId: "b1", group: "B", rank: 1 },
      { participantId: "b2", group: "B", rank: 2 },
    ];
    const qualifierIds = standings.map((row) => row.participantId);

    expect(orderQualifierIds(qualifierIds, standings, "standings")).toEqual([
      "a1",
      "b1",
      "a2",
      "b2",
    ]);
    expect(orderQualifierIds(qualifierIds, standings, "snake")).toEqual(["a1", "b1", "b2", "a2"]);
  });

  it("keeps final-stage opening pairs cross-group whenever the qualifier shape allows it", () => {
    const standings = [
      { participantId: "a1", group: "A", rank: 1 },
      { participantId: "a2", group: "A", rank: 2 },
      { participantId: "a3", group: "A", rank: 3 },
      { participantId: "b1", group: "B", rank: 1 },
      { participantId: "b2", group: "B", rank: 2 },
      { participantId: "b3", group: "B", rank: 3 },
      { participantId: "c1", group: "C", rank: 1 },
      { participantId: "c2", group: "C", rank: 2 },
    ];
    const ordered = orderQualifierIds(
      standings.map((row) => row.participantId),
      standings,
      "standings",
    );
    const groupById = new Map(standings.map((row) => [row.participantId, row.group]));

    expect(ordered).toEqual(["a1", "b1", "c1", "a2", "b2", "c2", "a3", "b3"]);
    expect(
      Array.from(
        { length: ordered.length / 2 },
        (_, index) => groupById.get(ordered[index * 2]) === groupById.get(ordered[index * 2 + 1]),
      ),
    ).toEqual([false, false, false, false]);
  });

  it("uses head-to-head before score difference for a two-player points tie", () => {
    const ranked = rankRoundRobin({
      participants: participants(4),
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 1, scoreB: 0 },
        { participantAId: "p1", participantBId: "p3", scoreA: 0, scoreB: 1 },
        { participantAId: "p1", participantBId: "p4", scoreA: 1, scoreB: 0 },
        { participantAId: "p2", participantBId: "p3", scoreA: 1, scoreB: 0 },
        { participantAId: "p2", participantBId: "p4", scoreA: 3, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 2,
    });

    expect(ranked.standings.findIndex((row) => row.participantId === "p1")).toBeLessThan(
      ranked.standings.findIndex((row) => row.participantId === "p2"),
    );
  });

  it("blocks an unresolved tie at the qualification boundary", () => {
    const ranked = rankRoundRobin({
      participants: participants(4),
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 2, scoreB: 0 },
        { participantAId: "p3", participantBId: "p4", scoreA: 2, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 1,
    });

    expect(ranked.canAdvance).toBe(false);
    expect(ranked.unresolvedParticipantIds.sort()).toEqual(["p1", "p3"]);
    expect(ranked.qualifierIds).toEqual([]);
  });

  it("returns standings-order qualifiers when the boundary is resolved", () => {
    const ranked = rankRoundRobin({
      participants: participants(4),
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 2, scoreB: 0 },
        { participantAId: "p1", participantBId: "p3", scoreA: 2, scoreB: 1 },
        { participantAId: "p1", participantBId: "p4", scoreA: 2, scoreB: 0 },
        { participantAId: "p2", participantBId: "p3", scoreA: 2, scoreB: 1 },
        { participantAId: "p2", participantBId: "p4", scoreA: 2, scoreB: 0 },
        { participantAId: "p3", participantBId: "p4", scoreA: 2, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 2,
    });

    expect(ranked.canAdvance).toBe(true);
    expect(ranked.qualifierIds).toEqual(["p1", "p2"]);
  });

  it("requires manual resolution for a three-way circular head-to-head tie", () => {
    const ranked = rankRoundRobin({
      participants: participants(3),
      matches: [
        { participantAId: "p1", participantBId: "p2", scoreA: 1, scoreB: 0 },
        { participantAId: "p2", participantBId: "p3", scoreA: 1, scoreB: 0 },
        { participantAId: "p3", participantBId: "p1", scoreA: 1, scoreB: 0 },
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 1,
    });

    expect(ranked.canAdvance).toBe(false);
    expect(ranked.unresolvedParticipantIds.sort()).toEqual(["p1", "p2", "p3"]);
  });

  // Squad Clash tie-break (owner decision 2026-12-08): points -> head-to-head for a
  // two-team tie only -> Kill Diff. A three-team tie skips head-to-head entirely.
  const m = (a: string, b: string, killDiffA?: number) => ({
    participantAId: a,
    participantBId: b,
    scoreA: 1,
    scoreB: 0,
    killDiffA,
    killDiffB: killDiffA === undefined ? undefined : -killDiffA,
  });
  // p1>p2, p2>p3, p3>p1 (circular) and all three beat p4; Kill Diff comes from the p4 games.
  const circularGroup = (kill: { p1: number; p2: number; p3: number }) =>
    rankRoundRobin({
      participants: participants(4),
      matches: [
        m("p1", "p2", 0),
        m("p2", "p3", 0),
        m("p3", "p1", 0),
        m("p1", "p4", kill.p1),
        m("p2", "p4", kill.p2),
        m("p3", "p4", kill.p3),
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 2,
    });

  it("breaks a circular three-team tie by accumulated Kill Diff", () => {
    const ranked = circularGroup({ p1: 10, p2: 5, p3: 3 });
    const killDiff = Object.fromEntries(
      ranked.standings.map((row) => [row.participantId, row.killDiff]),
    );

    expect(killDiff).toEqual({ p1: 10, p2: 5, p3: 3, p4: -18 });
    expect(ranked.standings.map((row) => row.participantId)).toEqual(["p1", "p2", "p3", "p4"]);
    expect(ranked.canAdvance).toBe(true);
    expect(ranked.qualifierIds).toEqual(["p1", "p2"]);
  });

  it("does not re-apply head-to-head after Kill Diff splits a three-team tie", () => {
    // p1 beat p2, but once p3 is ranked first Kill Diff still orders p2 above p1.
    const ranked = circularGroup({ p1: 3, p2: 5, p3: 10 });

    expect(ranked.standings.map((row) => row.participantId)).toEqual(["p3", "p2", "p1", "p4"]);
    expect(ranked.qualifierIds).toEqual(["p3", "p2"]);
  });

  it("blocks advancement when #1 and #2 stay tied after Kill Diff", () => {
    const ranked = circularGroup({ p1: 6, p2: 6, p3: -2 });

    expect(ranked.canAdvance).toBe(false);
    expect(ranked.unresolvedParticipantIds.sort()).toEqual(["p1", "p2"]);
    expect(ranked.qualifierIds).toEqual([]);
  });

  it("keeps head-to-head ahead of Kill Diff for a two-team tie", () => {
    // p1 and p2 both finish on 6 points; p1 won their meeting, p2 has far more Kill Diff.
    const ranked = rankRoundRobin({
      participants: participants(4),
      matches: [
        m("p1", "p2", 1),
        m("p4", "p1", 1),
        m("p1", "p3", 1),
        m("p2", "p3", 40),
        m("p2", "p4", 40),
        m("p3", "p4", 1),
      ],
      pointsWin: 3,
      pointsLoss: 0,
      topN: 2,
    });

    expect(ranked.standings.slice(0, 2).map((row) => row.participantId)).toEqual(["p1", "p2"]);
    expect(ranked.canAdvance).toBe(true);
  });
});

describe("tournament lifecycle", () => {
  const cases = [
    ["draft", "open_registration", "registration_open"],
    ["registration_open", "close_registration", "registration_closed"],
    ["registration_closed", "mark_ready", "ready"],
    ["ready", "start", "ongoing"],
    ["ongoing", "complete", "completed"],
    ["completed", "archive", "archived"],
  ] as const;

  it.each(cases)("%s + %s -> %s", (state, event, expected) => {
    expect(tournamentTransition(state, event)).toEqual({ ok: true, state: expected });
  });

  it("rejects invalid and destructive shortcuts", () => {
    expect(tournamentTransition("draft", "start")).toMatchObject({ ok: false });
    expect(tournamentTransition("ongoing", "open_registration")).toMatchObject({ ok: false });
    expect(tournamentTransition("archived", "start")).toMatchObject({ ok: false });
    expect(tournamentTransition("archived", "restore", "draft")).toEqual({
      ok: true,
      state: "draft",
    });
    expect(tournamentTransition("archived", "restore")).toMatchObject({ ok: false });
  });
});

describe("round_robin_balanced format", () => {
  it("uses default max 8 teams per group", () => {
    const stage = createPresetStages("round_robin_balanced")[0];
    const preview = buildStagePreview(stage, participants(17));

    expect(preview.groups.length).toBe(3);
    expect(preview.groups.map((g) => g.participantIds.length).sort()).toEqual([5, 6, 6]);
    expect(preview.matches.length).toBeGreaterThan(0);
    // No cross-group matches
    const groupByParticipant = new Map(
      preview.groups.flatMap((g) => g.participantIds.map((id) => [id, g.name] as const)),
    );
    for (const match of preview.matches) {
      expect(groupByParticipant.get(match.participantAId!)).toBe(
        groupByParticipant.get(match.participantBId!),
      );
    }
  });

  it("respects custom maxTeamsPerGroup", () => {
    const stage = createPresetStages("round_robin_balanced")[0];
    stage.config.maxTeamsPerGroup = 4;
    const preview = buildStagePreview(stage, participants(10));

    expect(preview.groups.length).toBe(3);
    expect(preview.groups.map((g) => g.participantIds.length).sort()).toEqual([3, 3, 4]);
  });

  it("deterministic for same input", () => {
    const stage = createPresetStages("round_robin_balanced")[0];
    const first = buildStagePreview(stage, participants(12));
    const second = buildStagePreview(stage, participants(12));

    expect(first).toEqual(second);
  });

  it("all participants appear exactly once", () => {
    const stage = createPresetStages("round_robin_balanced")[0];
    const preview = buildStagePreview(stage, participants(9));
    const grouped = preview.groups.flatMap((g) => g.participantIds);

    expect(new Set(grouped).size).toBe(9);
    expect(grouped).toHaveLength(9);
  });
});
