import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { afterAll, describe, expect, it } from "vitest";
import schema from "./schema";
import type { Doc, Id } from "./_generated/dataModel";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

/*
 * Release C format compatibility matrix (FIXTURE, convex-test; not authenticated E2E).
 *
 * Every cell walks the real admin + member mutations end to end:
 *   createEvent (registration_open)
 *     --members register (solo join | squad submit/accept/finalize + admin approve)-->
 *   close_registration (registration_closed)
 *     --solo_v2: [generateTeams when 5v5] + lockRoster--> roster locked
 *   stage 1: previewStage -> applyStage (re-apply must be idempotent) -> mark_ready (ready)
 *     -> publishStage -> start (ongoing)
 *   every match via updateMatchResult; multi-stage formats confirmAdvancement
 *     -> stage 2 apply (idempotent re-apply) -> publishStage -> startStage -> play
 *   -> completed with exactly one championParticipantId.
 * Member reads (getPublishedBracketForRoom, roomTournamentSummary.getForRoom) must equal
 * the admin records (getAdmin).
 *
 * Set WRITE_FORMAT_MATRIX=1 to regenerate qa/release-c/format-matrix.md from this run.
 */

const ADMIN = "format-matrix-admin";
const api = anyApi;
const ROLES = ["Roam", "Jungle", "Mid", "Gold", "EXP"];

const FORMATS = [
  ["round_robin", "Round Robin"],
  ["single_elimination", "Single Elimination"],
  ["double_elimination", "Double Elimination"],
  ["group_to_single", "Group Stage + Playoffs"],
  ["round_robin_to_single", "Round Robin -> Single Elimination"],
  ["round_robin_to_double", "Round Robin -> Double Elimination"],
] as const;
const MODES = [
  ["individual_1v1", "Individual 1v1"],
  ["individual_5v5", "Individual 5v5 (solo split)"],
  ["squad_5v5", "Squad 5v5"],
] as const;
type Mode = (typeof MODES)[number][0];
type Preset = (typeof FORMATS)[number][0];
type T = ReturnType<typeof createTest>;

// Expected outcome per cell. A string is the exact product rejection message.
const EXPECTED: Record<Preset, Record<Mode, "PASS" | string>> = {
  round_robin: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
  single_elimination: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
  double_elimination: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
  group_to_single: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
  round_robin_to_single: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
  round_robin_to_double: { individual_1v1: "PASS", individual_5v5: "PASS", squad_5v5: "PASS" },
};

// 6 entrants per cell: the smallest size every preset accepts (two groups of 3 for
// Group Stage, 4 qualifiers < 6 for Round Robin -> Double Elimination) and it forces
// elimination BYEs. Competition scale is in the acceptance fixtures (8 teams / 8 squads).
const ENTRANTS = 6;

function createTest() {
  return convexTest(schema, convexModules);
}

const as = (t: T, clerkId: string) =>
  t.withIdentity({ subject: clerkId, issuer: "https://clerk.test" });

async function seedMember(t: T, clerkId: string, index: number) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId: clerkId,
      displayName: `Member ${clerkId}`,
      whatsappName: `08123${index}`,
      ingameNickname: `nick-${clerkId}`,
      ingameNicknameDisplay: `Nick ${clerkId}`,
      mobileLegendId: `ml-${clerkId}`,
      mainRole: ROLES[index % 5],
      secondaryRole: ROLES[(index + 1) % 5],
      currentRank: "Mythic",
      currentRankStars: 10 + index,
      province: "DKI Jakarta",
      cityOrRegency: "Jakarta",
      reasonToJoin: "Community",
      cultureConsent: true,
      memberStatus: "verified_member",
      submittedAt: now,
      participationStatus: "active",
      allowNotifications: true,
      calendarConnected: false,
      registrationMode: "solo",
      createdAt: now,
      updatedAt: now,
    });
  });
}

async function storedLogo(t: T) {
  return await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" }));
    // convex-test omits MIME metadata on store(); emulate the browser upload receipt.
    await ctx.db.patch(id, { contentType: "image/png" } as never);
    return id;
  });
}

async function revisionOf(t: T, tournamentId: Id<"tournaments">) {
  return (await t.run((ctx) => ctx.db.get(tournamentId)))!.revision;
}

async function stagesOf(t: T, tournamentId: Id<"tournaments">) {
  return await t.run((ctx) =>
    ctx.db
      .query("tournamentStages")
      .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", tournamentId))
      .collect(),
  );
}

async function matchesOf(t: T, filter: { stageId?: Id<"tournamentStages">; tournamentId?: Id<"tournaments"> }) {
  return await t.run((ctx) =>
    filter.stageId
      ? ctx.db
          .query("tournamentMatches")
          .withIndex("by_stageId", (q) => q.eq("stageId", filter.stageId!))
          .collect()
      : ctx.db
          .query("tournamentMatches")
          .withIndex("by_tournamentId", (q) => q.eq("tournamentId", filter.tournamentId!))
          .collect(),
  );
}

async function createMatrixEvent(
  t: T,
  input: {
    preset: string;
    mode: Mode;
    capacity: number;
    name?: string;
    key?: string;
    bestOf?: number;
    playoffBestOf?: number;
    finalBestOf?: number;
    testEvent?: boolean;
  },
) {
  const now = Date.now();
  return (await t.mutation(api.tournaments.createEvent, {
    adminToken: ADMIN,
    idempotencyKey: input.key ?? `matrix-${input.preset}-${input.mode}`,
    name: input.name ?? `Matrix ${input.preset} ${input.mode}`,
    competitionType: input.mode === "individual_1v1" ? "1vs1" : "5v5",
    capacity: input.capacity,
    formatPreset: input.preset,
    ...(input.mode === "squad_5v5" ? { registrationMode: "squad" } : {}),
    bestOf: input.bestOf ?? 1,
    ...(input.playoffBestOf ? { playoffBestOf: input.playoffBestOf } : {}),
    ...(input.finalBestOf ? { finalBestOf: input.finalBestOf } : {}),
    ...(input.testEvent ? { testEvent: true } : {}),
    openRegistration: true,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 7 * 86_400_000).toISOString(),
    matchAt: new Date(now + 14 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
  })) as { roomId: Id<"rooms">; tournamentId: Id<"tournaments">; roomCode: string };
}

/** Solo entrants join through the member mutation; returns their clerk ids. */
async function registerSolo(t: T, roomId: Id<"rooms">, count: number, prefix: string) {
  const clerkIds: string[] = [];
  for (let index = 0; index < count; index++) {
    const clerkId = `${prefix}-${index}`;
    await seedMember(t, clerkId, index);
    await as(t, clerkId).mutation(api.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: clerkId,
      roomId,
    });
    clerkIds.push(clerkId);
  }
  return clerkIds;
}

/** Captain submits, invitees accept, captain finalizes, admin approves. */
async function registerApprovedSquads(
  t: T,
  tournamentId: Id<"tournaments">,
  count: number,
  prefix: string,
) {
  const clerkIds: string[] = [];
  for (let squad = 0; squad < count; squad++) {
    const profileIds = [];
    for (let player = 0; player < 5; player++) {
      const clerkId = `${prefix}-s${squad}p${player}`;
      profileIds.push(await seedMember(t, clerkId, player));
      clerkIds.push(clerkId);
    }
    const captain = `${prefix}-s${squad}p0`;
    const draft = await as(t, captain).mutation(api.tournamentSquads.submit, {
      tournamentId,
      name: `Squad ${squad + 1}`,
      logoStorageId: await storedLogo(t),
      playerProfileIds: profileIds,
      substituteProfileIds: [],
    });
    for (let player = 1; player < 5; player++) {
      await as(t, `${prefix}-s${squad}p${player}`).mutation(
        api.tournamentSquads.respondInvitation,
        { squadId: draft.squadId, accept: true },
      );
    }
    await as(t, captain).mutation(api.tournamentSquads.finalize, { squadId: draft.squadId });
    await t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId: draft.squadId,
      decision: "approve",
    });
  }
  return clerkIds;
}

async function lockSoloRoster(t: T, tournamentId: Id<"tournaments">, mode: Mode) {
  let expectedRevision = await revisionOf(t, tournamentId);
  if (mode === "individual_5v5") {
    const preview = await t.query(api.tournaments.previewTeamGeneration, {
      adminToken: ADMIN,
      tournamentId,
    });
    const generated = await t.mutation(api.tournaments.generateTeams, {
      adminToken: ADMIN,
      tournamentId,
      expectedRevision: preview.expectedRevision,
      previewFingerprint: preview.fingerprint,
    });
    expectedRevision = generated.revision;
  }
  await t.mutation(api.tournaments.lockRoster, { adminToken: ADMIN, tournamentId, expectedRevision });
}

/** preview -> apply -> re-apply (must be idempotent, no new rows). */
async function applyStageTwice(
  t: T,
  tournamentId: Id<"tournaments">,
  stageId: Id<"tournamentStages">,
) {
  const expectedRevision = await revisionOf(t, tournamentId);
  const preview = await t.query(api.tournaments.previewStage, {
    adminToken: ADMIN,
    tournamentId,
    stageId,
    expectedRevision,
  });
  const args = { adminToken: ADMIN, tournamentId, stageId, expectedRevision, previewToken: preview.previewToken };
  const first = await t.mutation(api.tournaments.applyStage, args);
  const again = await t.mutation(api.tournaments.applyStage, args);
  expect(first.idempotent).toBe(false);
  expect(again).toMatchObject({ idempotent: true, matchCount: first.matchCount });
  expect(await matchesOf(t, { stageId })).toHaveLength(first.matchCount);
  return preview;
}

/**
 * Plays every playable match through the official result mutation. Lower strength index
 * wins, except the Double Elimination grand final where the upper-bracket side (A) wins.
 */
async function playStage(
  t: T,
  stageId: Id<"tournamentStages">,
  strength: Map<string, number>,
) {
  for (let step = 0; step < 200; step++) {
    const matches = (await matchesOf(t, { stageId })).sort(
      (a, b) => a.round - b.round || a.matchNumber - b.matchNumber || a.matchKey.localeCompare(b.matchKey),
    );
    const next = matches.find((m) => m.status === "scheduled" && m.participantAId && m.participantBId);
    if (!next) {
      const unsettled = matches.filter((m) => !["finished", "bye", "not_required"].includes(m.status));
      if (unsettled.length > 0) {
        throw new Error(`stalled: ${unsettled.map((m) => `${m.matchKey}:${m.status}`).join(", ")}`);
      }
      return matches;
    }
    const a = strength.get(String(next.participantAId)) ?? 999;
    const b = strength.get(String(next.participantBId)) ?? 999;
    const aWins = next.bracketSection === "grand_final" || a <= b;
    const wins = Math.ceil(next.bestOf / 2);
    const result = await t.mutation(api.tournaments.updateMatchResult, {
      adminToken: ADMIN,
      matchId: next._id,
      scoreA: aWins ? wins : 0,
      scoreB: aWins ? 0 : wins,
      expectedResultRevision: next.resultRevision ?? 0,
    });
    if (next.bracketSection === "round_robin" && !result.tournamentCompleted) {
      // Squad Clash ranks group ties by Kill Diff; every group result carries one.
      await t.mutation(api.tournaments.setMatchKillDiff, {
        adminToken: ADMIN,
        matchId: next._id,
        killDiffA: aWins ? 5 : -5,
        killDiffB: aWins ? -5 : 5,
        expectedResultRevision: (next.resultRevision ?? 0) + 1,
      });
    }
  }
  throw new Error("match limit exceeded");
}

async function selectedParticipants(t: T, tournamentId: Id<"tournaments">) {
  return (
    await t.run((ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    )
  ).filter((row) => row.status === "selected");
}

/** Runs every stage from the first apply to completion. */
async function runCompetition(t: T, tournamentId: Id<"tournaments">) {
  const participants = await selectedParticipants(t, tournamentId);
  const strength = new Map(
    [...participants]
      .sort((a, b) => a._creationTime - b._creationTime)
      .map((row, index) => [String(row._id), index] as const),
  );
  const stages = await stagesOf(t, tournamentId);
  const previews = [];
  previews.push(await applyStageTwice(t, tournamentId, stages[0]._id));
  await t.mutation(api.tournaments.transition, { adminToken: ADMIN, tournamentId, event: "mark_ready" });
  await t.mutation(api.tournaments.publishStage, {
    adminToken: ADMIN,
    tournamentId,
    stageId: stages[0]._id,
    expectedRevision: await revisionOf(t, tournamentId),
  });
  await t.mutation(api.tournaments.transition, {
    adminToken: ADMIN,
    tournamentId,
    event: "start",
    confirmEarlyStart: true,
  });
  await playStage(t, stages[0]._id, strength);

  for (let order = 1; order < stages.length; order++) {
    const source = stages[order - 1];
    const expectedRevision = await revisionOf(t, tournamentId);
    const advancement = await t.query(api.tournaments.previewAdvancement, {
      adminToken: ADMIN,
      tournamentId,
      stageId: source._id,
      expectedRevision,
    });
    expect(advancement.canAdvance).toBe(true);
    await t.mutation(api.tournaments.confirmAdvancement, {
      adminToken: ADMIN,
      tournamentId,
      stageId: source._id,
      expectedRevision,
    });
    const stageId = stages[order]._id;
    previews.push(await applyStageTwice(t, tournamentId, stageId));
    await t.mutation(api.tournaments.publishStage, {
      adminToken: ADMIN,
      tournamentId,
      stageId,
      expectedRevision: await revisionOf(t, tournamentId),
    });
    await t.mutation(api.tournaments.startStage, { adminToken: ADMIN, tournamentId, stageId });
    await playStage(t, stageId, strength);
  }
  return { participants, previews, stages };
}

/** Member-facing reads must mirror the admin records exactly. */
async function assertMemberReadMatchesAdmin(
  t: T,
  event: { roomId: Id<"rooms">; tournamentId: Id<"tournaments">; roomCode: string },
  memberClerkId: string,
) {
  const tournament = (await t.run((ctx) => ctx.db.get(event.tournamentId))) as Doc<"tournaments">;
  const admin = await t.query(api.tournaments.getAdmin, {
    adminToken: ADMIN,
    tournamentId: event.tournamentId,
  });
  const member = as(t, memberClerkId);
  const bracket = await member.query(api.tournaments.getPublishedBracketForRoom, {
    roomCode: event.roomCode,
  });
  const summary = await member.query(api.roomTournamentSummary.getForRoom, { roomId: event.roomId });

  expect(bracket.state).toBe("published");
  expect(bracket.tournament.status).toBe("completed");
  expect(summary).toMatchObject({ tournamentId: event.tournamentId, tournamentStatus: "completed" });

  const shape = (m: any) => ({
    _id: String(m._id),
    stageId: String(m.stageId),
    matchKey: m.matchKey,
    participantAId: m.participantAId ? String(m.participantAId) : null,
    participantBId: m.participantBId ? String(m.participantBId) : null,
    scoreA: m.scoreA ?? null,
    scoreB: m.scoreB ?? null,
    winnerParticipantId: m.winnerParticipantId ? String(m.winnerParticipantId) : null,
    status: m.status,
  });
  const byId = (a: { _id: string }, b: { _id: string }) => a._id.localeCompare(b._id);
  expect(bracket.matches.map(shape).sort(byId)).toEqual(admin.matches.map(shape).sort(byId));
  expect(bracket.participants.map((p: any) => String(p._id)).sort()).toEqual(
    (await selectedParticipants(t, event.tournamentId)).map((p) => String(p._id)).sort(),
  );

  // The member-visible deciding match crowns the same champion the admin record holds.
  const champion = String(tournament.championParticipantId);
  const finalStage = bracket.matches.filter(
    (m: any) => m.status === "finished" && m.stageId === tournament.activeStageId,
  );
  const grandFinals = finalStage
    .filter((m: any) => m.bracketSection === "grand_final")
    .sort((a: any, b: any) => b.round - a.round);
  const decider = grandFinals.length > 0 ? [grandFinals[0]] : finalStage.filter((m: any) => !m.nextMatchKey);
  if (bracket.stages.at(-1).type === "round_robin") {
    const leader = bracket.standings.find((row: any) => row.rank === 1);
    expect(String(leader.participantId)).toBe(champion);
  } else {
    expect(decider.length).toBeGreaterThan(0);
    expect(decider.map((m: any) => String(m.winnerParticipantId))).toContain(champion);
  }
}

type CellResult = { status: "PASS" } | { status: "REJECTED"; reason: string };
const results = new Map<string, CellResult>();

async function runCell(preset: Preset, mode: Mode): Promise<CellResult> {
  const t = createTest();
  await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
  let event;
  try {
    event = await createMatrixEvent(t, { preset, mode, capacity: ENTRANTS });
  } catch (error) {
    return { status: "REJECTED", reason: `createEvent: ${(error as Error).message}` };
  }
  const prefix = `${preset}-${mode}`;
  const clerkIds =
    mode === "squad_5v5"
      ? await registerApprovedSquads(t, event.tournamentId, ENTRANTS, prefix)
      : await registerSolo(t, event.roomId, mode === "individual_5v5" ? ENTRANTS * 5 : ENTRANTS, prefix);
  await t.mutation(api.tournaments.transition, {
    adminToken: ADMIN,
    tournamentId: event.tournamentId,
    event: "close_registration",
  });
  if (mode !== "squad_5v5") await lockSoloRoster(t, event.tournamentId, mode);

  const { participants, stages } = await runCompetition(t, event.tournamentId);
  expect(participants).toHaveLength(ENTRANTS);
  if (mode !== "individual_1v1") expect(participants.every((p) => p.sourceType === "team")).toBe(true);

  const tournament = await t.run((ctx) => ctx.db.get(event.tournamentId));
  expect(tournament?.status).toBe("completed");
  expect(tournament?.championParticipantId).toBeDefined();
  expect(participants.map((p) => String(p._id))).toContain(String(tournament!.championParticipantId));

  // No duplicate generation anywhere: one row per (stage, matchKey) and per RR pairing.
  const all = await matchesOf(t, { tournamentId: event.tournamentId });
  const keys = all.map((m) => `${m.stageId}:${m.matchKey}`);
  expect(new Set(keys).size).toBe(keys.length);
  for (const stage of stages.filter((s) => s.type === "round_robin")) {
    const pairs = all
      .filter((m) => m.stageId === stage._id)
      .map((m) => [String(m.participantAId), String(m.participantBId)].sort().join(":"));
    expect(new Set(pairs).size).toBe(pairs.length);
  }

  await assertMemberReadMatchesAdmin(t, event, clerkIds[0]);
  return { status: "PASS" };
}

describe("Release C format compatibility matrix (fixture)", () => {
  for (const [preset, formatLabel] of FORMATS) {
    for (const [mode, modeLabel] of MODES) {
      const expected = EXPECTED[preset][mode];
      it(`${formatLabel} x ${modeLabel}: ${expected === "PASS" ? "plays to one champion" : "is rejected"}`, async () => {
        if (expected === "PASS") {
          const result = await runCell(preset, mode);
          expect(result, JSON.stringify(result)).toEqual({ status: "PASS" });
          results.set(`${preset}|${mode}`, result);
        } else {
          await expect(runCell(preset, mode)).rejects.toThrow(expected);
          results.set(`${preset}|${mode}`, { status: "REJECTED", reason: expected });
        }
      }, 120_000);
    }
  }

  it("rejects squad registration on a 1vs1 event with the real product error", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const now = Date.now();
    await expect(
      t.mutation(api.tournaments.createEvent, {
        adminToken: ADMIN,
        idempotencyKey: "matrix-squad-1v1",
        name: "Squad 1v1",
        competitionType: "1vs1",
        capacity: 4,
        formatPreset: "single_elimination",
        registrationMode: "squad",
        registrationStartsAt: new Date(now - 60_000).toISOString(),
        registrationDeadlineAt: new Date(now + 86_400_000).toISOString(),
        matchAt: new Date(now + 2 * 86_400_000).toISOString(),
        timezoneLabel: "WIB",
      }),
    ).rejects.toThrow("Pendaftaran squad hanya untuk kompetisi 5v5.");
  });

  it("rejects a capacity whose qualifiers would include every entrant", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    for (const preset of ["group_to_single", "round_robin_to_double"]) {
      await expect(
        createMatrixEvent(t, { preset, mode: "squad_5v5", capacity: 4, key: `matrix-cap4-${preset}` }),
      ).rejects.toThrow("Qualifier harus lebih sedikit dari participant stage.");
    }
  });
});

afterAll(() => {
  if (process.env.WRITE_FORMAT_MATRIX !== "1") return;
  if (results.size !== FORMATS.length * MODES.length) return; // partial run: do not overwrite
  const cell = (r: CellResult) => (r.status === "PASS" ? "PASS" : `REJECTED (${r.reason})`);
  const lines = [
    "# Release C format compatibility matrix",
    "",
    "Generated by `WRITE_FORMAT_MATRIX=1 npx vitest run convex/format_matrix.integration.test.ts`.",
    "",
    "**Evidence class: FIXTURE (convex-test), not authenticated E2E.** Each PASS cell ran the real",
    "admin and member mutations: `tournaments.createEvent` -> member registration",
    "(`tournamentParticipation.joinTournamentSolo` or `tournamentSquads.submit/respondInvitation/finalize`",
    "+ `tournamentSquads.review`) -> `close_registration` -> (`generateTeams`) + `lockRoster` for solo",
    "events -> `previewStage/applyStage` (re-apply asserted idempotent with no new rows) -> `mark_ready`",
    "-> `publishStage` -> `start` -> every match via `updateMatchResult` -> `confirmAdvancement` +",
    "stage 2 apply/publish/`startStage` for two-stage formats -> `completed` with one champion.",
    "Member reads (`getPublishedBracketForRoom`, `roomTournamentSummary.getForRoom`, as a member",
    "identity) were asserted equal to the admin record (`tournaments.getAdmin`). Entrants per cell: " +
      `${ENTRANTS}.`,
    "",
    `| Format | ${MODES.map(([, label]) => label).join(" | ")} |`,
    `|---|${MODES.map(() => "---").join("|")}|`,
    ...FORMATS.map(
      ([preset, label]) =>
        `| ${label} | ${MODES.map(([mode]) => cell(results.get(`${preset}|${mode}`)!)).join(" | ")} |`,
    ),
    "",
    "Additional explicit rejection: squad registration on a 1vs1 event -> REJECTED",
    "(`Pendaftaran squad hanya untuk kompetisi 5v5.`) at `tournaments.createEvent`.",
    "Capacity guard: Group Stage + Playoffs and Round Robin -> Double Elimination at 4 entrants ->",
    "REJECTED (`Qualifier harus lebih sedikit dari participant stage.`) at `tournaments.createEvent`.",
    "",
  ];
  const dir = resolve(__dirname, "../qa/release-c");
  mkdirSync(dir, { recursive: true });
  writeFileSync(resolve(dir, "format-matrix.md"), lines.join("\n"));
});
