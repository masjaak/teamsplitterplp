import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

/*
 * Release C acceptance runs A and B — FIXTURE (convex-test), NOT authenticated E2E.
 * Real mutations end to end; members act through t.withIdentity, admins through a
 * superadmin token. Evidence summary: qa/release-c/acceptance-fixtures.md.
 *
 * Run A (Season 3-style solo event), tournament state path:
 *   registration_open --40 solo joins (+1 waitlist, +1 ineligible rejected)-->
 *   registration_closed --Team Splitter draft: preview, manual swap, names, captains,
 *   logos; saveTeamDraft; publishTeamDraft (rosterStatus pending -> locked)-->
 *   RR stage applied -> ready -> published -> ongoing -> advancement -> DE playoff -> completed
 *
 * Run B (Squad Clash preset), squad state path per squad:
 *   draft --all invitees accept--> finalize --> pending --admin approve--> approved
 *   draft --invitee rejects--> PIC replaces --> replacement accepts --> finalize ...
 *   pending --admin reject (reason required)--> rejected
 *   tournament: 8 approved -> close -> 2x4 BO1 groups (12) -> BO3 crossover semis
 *   -> BO5 final -> completed -> trashEvent -> previewEventPurge/purgeEvent -> 0 rows
 */

const ADMIN = "acceptance-fixture-admin";
const api = anyApi;
const ROLES = ["Roam", "Jungle", "Mid", "Gold", "EXP"];
type T = ReturnType<typeof createTest>;

function createTest() {
  return convexTest(schema, convexModules);
}

const as = (t: T, clerkId: string) =>
  t.withIdentity({ subject: clerkId, issuer: "https://clerk.test" });

async function seedMember(t: T, clerkId: string, index: number, overrides = {}) {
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
      ...overrides,
    });
  });
}

/** Stands in for the browser POST to the upload URL the real mutation hands out. */
async function uploadedLogo(t: T) {
  return await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(64)], { type: "image/png" }));
    // convex-test omits MIME metadata on store(); emulate the browser upload receipt.
    await ctx.db.patch(id, { contentType: "image/png" } as never);
    return id;
  });
}

async function createEvent(t: T, input: Record<string, unknown>) {
  const now = Date.now();
  return (await t.mutation(api.tournaments.createEvent, {
    adminToken: ADMIN,
    competitionType: "5v5",
    capacity: 8,
    testEvent: true,
    openRegistration: true,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 7 * 86_400_000).toISOString(),
    matchAt: new Date(now + 14 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
    ...input,
  })) as { roomId: Id<"rooms">; tournamentId: Id<"tournaments">; roomCode: string };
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

async function stageMatches(t: T, stageId: Id<"tournamentStages">) {
  return await t.run((ctx) =>
    ctx.db
      .query("tournamentMatches")
      .withIndex("by_stageId", (q) => q.eq("stageId", stageId))
      .collect(),
  );
}

async function selected(t: T, tournamentId: Id<"tournaments">) {
  return (
    await t.run((ctx) =>
      ctx.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    )
  ).filter((row) => row.status === "selected");
}

/** preview -> apply -> re-apply (idempotent). Returns the preview. */
async function applyStage(t: T, tournamentId: Id<"tournaments">, stageId: Id<"tournamentStages">) {
  const expectedRevision = await revisionOf(t, tournamentId);
  const preview = await t.query(api.tournaments.previewStage, {
    adminToken: ADMIN,
    tournamentId,
    stageId,
    expectedRevision,
  });
  const args = { adminToken: ADMIN, tournamentId, stageId, expectedRevision, previewToken: preview.previewToken };
  const first = await t.mutation(api.tournaments.applyStage, args);
  expect(await t.mutation(api.tournaments.applyStage, args)).toMatchObject({
    idempotent: true,
    matchCount: first.matchCount,
  });
  return preview;
}

async function publishAndStartFirstStage(t: T, tournamentId: Id<"tournaments">, stageId: Id<"tournamentStages">) {
  await t.mutation(api.tournaments.transition, { adminToken: ADMIN, tournamentId, event: "mark_ready" });
  await t.mutation(api.tournaments.publishStage, {
    adminToken: ADMIN,
    tournamentId,
    stageId,
    expectedRevision: await revisionOf(t, tournamentId),
  });
  await t.mutation(api.tournaments.transition, {
    adminToken: ADMIN,
    tournamentId,
    event: "start",
    confirmEarlyStart: true,
  });
}

async function advanceAndStart(t: T, tournamentId: Id<"tournaments">, fromStageId: Id<"tournamentStages">, toStageId: Id<"tournamentStages">) {
  const expectedRevision = await revisionOf(t, tournamentId);
  const advancement = await t.query(api.tournaments.previewAdvancement, {
    adminToken: ADMIN,
    tournamentId,
    stageId: fromStageId,
    expectedRevision,
  });
  expect(advancement.canAdvance).toBe(true);
  await t.mutation(api.tournaments.confirmAdvancement, {
    adminToken: ADMIN,
    tournamentId,
    stageId: fromStageId,
    expectedRevision,
  });
  await applyStage(t, tournamentId, toStageId);
  await t.mutation(api.tournaments.publishStage, {
    adminToken: ADMIN,
    tournamentId,
    stageId: toStageId,
    expectedRevision: await revisionOf(t, tournamentId),
  });
  await t.mutation(api.tournaments.startStage, { adminToken: ADMIN, tournamentId, stageId: toStageId });
  return advancement;
}

/** Plays every match via updateMatchResult; lower strength wins, grand final side A wins. */
async function playStage(t: T, stageId: Id<"tournamentStages">, strength: Map<string, number>) {
  for (let step = 0; step < 200; step++) {
    const matches = (await stageMatches(t, stageId)).sort(
      (a, b) => a.round - b.round || a.matchNumber - b.matchNumber || a.matchKey.localeCompare(b.matchKey),
    );
    const next = matches.find((m) => m.status === "scheduled" && m.participantAId && m.participantBId);
    if (!next) {
      expect(matches.filter((m) => !["finished", "bye", "not_required"].includes(m.status))).toEqual([]);
      return matches;
    }
    const aWins =
      next.bracketSection === "grand_final" ||
      (strength.get(String(next.participantAId)) ?? 999) <= (strength.get(String(next.participantBId)) ?? 999);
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

function strengthOf(participants: Array<{ _id: string; _creationTime: number }>) {
  return new Map(
    [...participants]
      .sort((a, b) => a._creationTime - b._creationTime)
      .map((row, index) => [String(row._id), index] as const),
  );
}

/** Member bracket read must carry exactly the admin match records. */
async function expectMemberBracketEqualsAdmin(t: T, tournamentId: Id<"tournaments">, roomCode: string, clerkId: string) {
  const admin = await t.query(api.tournaments.getAdmin, { adminToken: ADMIN, tournamentId });
  const bracket = await as(t, clerkId).query(api.tournaments.getPublishedBracketForRoom, { roomCode });
  const shape = (m: any) =>
    [String(m._id), m.matchKey, String(m.participantAId), String(m.participantBId), m.scoreA, m.scoreB, String(m.winnerParticipantId), m.status, m.bestOf].join("|");
  expect(bracket.state).toBe("published");
  expect(bracket.matches.map(shape).sort()).toEqual(admin.matches.map(shape).sort());
  return bracket;
}

describe("Acceptance Run A — Season 3-style solo event (FIXTURE)", () => {
  it("40 solo players -> 8 drafted teams -> RR -> DE -> champion -> member summary", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const event = await createEvent(t, {
      idempotencyKey: "acceptance-run-a-season3",
      name: "PLP Acceptance Season 3 Fixture",
      formatPreset: "round_robin_to_double",
    });

    // Registration: 40 eligible solo members fill the main quota.
    const clerkIds: string[] = [];
    for (let index = 0; index < 40; index++) {
      const clerkId = `a-member-${index}`;
      await seedMember(t, clerkId, index);
      await as(t, clerkId).mutation(api.tournamentParticipation.joinTournamentSolo, { clerkUserId: clerkId, roomId: event.roomId });
      clerkIds.push(clerkId);
    }
    // An unverified member is refused. (A 41st, waitlisted entrant blocks the bracket:
    // see the waitlist DEFECT test below, so Run A keeps exactly 40 entrants.)
    await seedMember(t, "a-unverified", 0, { memberStatus: "pending_review" });
    await expect(
      as(t, "a-unverified").mutation(api.tournamentParticipation.joinTournamentSolo, { clerkUserId: "a-unverified", roomId: event.roomId }),
    ).rejects.toThrow();

    await t.mutation(api.tournaments.transition, { adminToken: ADMIN, tournamentId: event.tournamentId, event: "close_registration" });

    // Team Splitter draft: balanced preview, one manual same-role swap, names, captains, logos.
    const preview = await t.query(api.tournaments.previewTeamGeneration, { adminToken: ADMIN, tournamentId: event.tournamentId });
    expect(preview.teamCount).toBe(8);
    const teams = preview.teams.map((team: any) => ({
      teamIndex: team.teamIndex,
      players: team.players.map((p: any) => ({ id: p.playerId as string, role: p.assignedRole as string })),
    }));
    const swapRole = teams[0].players[0].role;
    const fromA = teams[0].players.findIndex((p: any) => p.role === swapRole);
    const fromB = teams[1].players.findIndex((p: any) => p.role === swapRole);
    const movedToB = teams[0].players[fromA].id;
    const movedToA = teams[1].players[fromB].id;
    [teams[0].players[fromA], teams[1].players[fromB]] = [teams[1].players[fromB], teams[0].players[fromA]];

    expect(await t.mutation(api.tournaments.generateTeamLogoUploadUrl, { adminToken: ADMIN })).toEqual(expect.any(String));
    const logos = [];
    for (let i = 0; i < teams.length; i++) logos.push(await uploadedLogo(t));
    const draft = teams.map((team: any, i: number) => ({
      teamIndex: team.teamIndex,
      name: `Season Team ${i + 1}`,
      captainPlayerId: team.players[1].id,
      logoStorageId: logos[i],
      playerIds: team.players.map((p: any) => p.id),
    }));
    await t.mutation(api.tournaments.saveTeamDraft, { adminToken: ADMIN, tournamentId: event.tournamentId, teams: draft });
    await t.mutation(api.tournaments.publishTeamDraft, { adminToken: ADMIN, tournamentId: event.tournamentId });

    const published = await selected(t, event.tournamentId);
    expect(published).toHaveLength(8);
    const byName = new Map(published.map((p) => [p.displayName, p]));
    expect(byName.get("Season Team 1")?.rosterPlayerIds?.map(String)).toContain(movedToA);
    expect(byName.get("Season Team 2")?.rosterPlayerIds?.map(String)).toContain(movedToB);
    for (const [i, entry] of draft.entries()) {
      const row = byName.get(entry.name)!;
      expect(row.captainPlayerId).toBe(entry.captainPlayerId);
      expect(row.logoStorageId).toBe(logos[i]);
      expect(row.catalogIdentity?.logoSrc).toBe(await t.run((ctx) => ctx.storage.getUrl(logos[i])));
      expect(row.rosterPlayerIds).toHaveLength(5);
    }
    const tournament = await t.run((ctx) => ctx.db.get(event.tournamentId));
    expect(tournament?.rosterStatus).toBe("locked");
    const allRostered = published.flatMap((p) => (p.rosterPlayerIds ?? []).map(String));
    expect(new Set(allRostered).size).toBe(40);

    // Member sees their published team.
    const memberTeam = await as(t, clerkIds[0]).query(api.tournamentParticipation.getMyTournamentParticipation, { roomId: event.roomId });
    expect(memberTeam).toMatchObject({ status: "assigned", team: { rosterCount: 5 } });
    // Member team name vs admin name: see the DEFECT test below.
    expect(published.map((p) => String(p._id))).toContain(memberTeam.team.teamId);
    const publicView = await t.query(api.tournaments.getPublic, { tournamentId: event.tournamentId });
    expect(publicView.participants.map((p: any) => p.displayName).sort()).toEqual(draft.map((d: any) => d.name).sort());

    // Competition: RR (one balanced group of 8, 28 matches) -> top 4 -> Double Elimination.
    const strength = strengthOf(published);
    const [rr, de] = await stagesOf(t, event.tournamentId);
    const rrPreview = await applyStage(t, event.tournamentId, rr._id);
    expect(rrPreview.matches).toHaveLength(28);
    await publishAndStartFirstStage(t, event.tournamentId, rr._id);
    await playStage(t, rr._id, strength);
    const advancement = await advanceAndStart(t, event.tournamentId, rr._id, de._id);
    expect(advancement.qualifierIds).toHaveLength(4);
    await playStage(t, de._id, strength);

    const done = await t.run((ctx) => ctx.db.get(event.tournamentId));
    expect(done?.status).toBe("completed");
    expect(advancement.qualifierIds.map(String)).toContain(String(done!.championParticipantId));

    // Member-facing summary equals the admin record.
    const bracket = await expectMemberBracketEqualsAdmin(t, event.tournamentId, event.roomCode, clerkIds[7]);
    const grandFinal = bracket.matches
      .filter((m: any) => m.bracketSection === "grand_final" && m.status === "finished")
      .sort((a: any, b: any) => b.round - a.round)[0];
    expect(String(grandFinal.winnerParticipantId)).toBe(String(done!.championParticipantId));
    await expect(
      as(t, clerkIds[7]).query(api.roomTournamentSummary.getForRoom, { roomId: event.roomId }),
    ).resolves.toMatchObject({ tournamentStatus: "completed", participantMode: "team", registrationPolicy: "solo_v2" });
  }, 180_000);

  /** 2-team solo event (10 main entrants + optional waitlist) published via the draft. */
  async function publishedTwoTeamEvent(key: string, waitlisted = 0) {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const event = await createEvent(t, { idempotencyKey: key, name: `Fixture ${key}`, formatPreset: "single_elimination", capacity: 2 });
    for (let index = 0; index < 10 + waitlisted; index++) {
      await seedMember(t, `${key}-${index}`, index);
      await as(t, `${key}-${index}`).mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: `${key}-${index}`,
        roomId: event.roomId,
      });
    }
    await t.mutation(api.tournaments.transition, { adminToken: ADMIN, tournamentId: event.tournamentId, event: "close_registration" });
    const preview = await t.query(api.tournaments.previewTeamGeneration, { adminToken: ADMIN, tournamentId: event.tournamentId });
    const teams = preview.teams.map((team: any, i: number) => ({
      teamIndex: team.teamIndex,
      name: `Admin Team ${i + 1}`,
      captainPlayerId: team.players[0].playerId,
      playerIds: team.players.map((p: any) => p.playerId),
    }));
    await t.mutation(api.tournaments.saveTeamDraft, { adminToken: ADMIN, tournamentId: event.tournamentId, teams });
    await t.mutation(api.tournaments.publishTeamDraft, { adminToken: ADMIN, tournamentId: event.tournamentId });
    return { t, event };
  }

  // Regressions for defects found by Run A (fixed 2026-11-30); previously it.fails and
  // turns red once fixed: flip each to it() with the fix.
  //
  // DEFECT 1: member "my team" projections prefer the catalog identity name over the
  // admin-set team name, so the member sees e.g. "Lembur Legends" while the public bracket
  // shows "Season Team 1".
  it("DEFECT 1 (fixed): member team projections show the admin-published team name", async () => {
    const { t, event } = await publishedTwoTeamEvent("defect-name");
    const member = as(t, "defect-name-0");
    const mine = await member.query(api.tournamentParticipation.getMyTournamentParticipation, { roomId: event.roomId });
    const adminName = (await t.run((ctx) => ctx.db.get(mine.team.teamId as Id<"tournamentParticipants">)))!.displayName;
    expect(adminName).toMatch(/^Admin Team /);
    expect(mine.team.teamName).toBe(adminName);
    const active = await member.query(api.tournamentParticipation.listMyActiveTournamentParticipations, {});
    expect(active[0].team.teamName).toBe(adminName);
  }, 60_000);

  // DEFECT 2: a waitlisted solo_v2 registrant (status "Waitlist", isValid true) is counted
  // as an eligible room player by team readiness, so applyStage refuses the bracket with
  // "1 peserta eligible belum memiliki team." even though the roster is locked.
  it("DEFECT 2 (fixed): a waitlisted registrant does not block the bracket after teams are published", async () => {
    const { t, event } = await publishedTwoTeamEvent("defect-waitlist", 1);
    await expect(
      as(t, "defect-waitlist-10").query(api.tournamentParticipation.getMyTournamentParticipation, { roomId: event.roomId }),
    ).resolves.toMatchObject({ status: "waitlisted" });
    const [stage] = await stagesOf(t, event.tournamentId);
    const preview = await applyStage(t, event.tournamentId, stage._id);
    expect(preview.matches).toHaveLength(1);
  }, 60_000);
});

describe("Acceptance Run B — Squad Clash preset (FIXTURE)", () => {
  it("PIC squads with invitations -> 8 approved -> 2x4 BO1 -> BO3 semis -> BO5 final -> purge to zero rows", async () => {
    const t = createTest();
    await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
    const event = await createEvent(t, {
      idempotencyKey: "acceptance-run-b-squad-clash",
      name: "Squad Clash Acceptance Fixture",
      formatPreset: "group_to_single",
      registrationMode: "squad",
      squadMaxSubstitutes: 2,
      bestOf: 1,
      playoffBestOf: 3,
      finalBestOf: 5,
    });
    const tournamentId = event.tournamentId;

    // 9 squads x (5 main + 1 substitute) + 1 replacement member.
    const profile: Record<string, Id<"profiles">> = {};
    for (let squad = 0; squad < 9; squad++) {
      for (let slot = 0; slot < 6; slot++) {
        profile[`b-s${squad}p${slot}`] = await seedMember(t, `b-s${squad}p${slot}`, slot);
      }
    }
    profile["b-replacement"] = await seedMember(t, "b-replacement", 4);
    const mains = (squad: number) => [0, 1, 2, 3, 4].map((slot) => profile[`b-s${squad}p${slot}`]);
    const sub = (squad: number) => [profile[`b-s${squad}p5`]];

    // The PIC obtains a real upload URL before storing the logo.
    expect(await as(t, "b-s0p0").mutation(api.tournamentSquads.generateLogoUploadUrl, {})).toEqual(expect.any(String));

    const squadIds: Id<"tournamentSquads">[] = [];
    for (let squad = 0; squad < 9; squad++) {
      const pic = `b-s${squad}p0`;
      const { squadId, status } = await as(t, pic).mutation(api.tournamentSquads.submit, {
        tournamentId,
        name: `Clash Squad ${squad + 1}`,
        logoStorageId: await uploadedLogo(t),
        playerProfileIds: mains(squad),
        substituteProfileIds: sub(squad),
      });
      expect(status).toBe("draft");
      squadIds.push(squadId);
      const respond = (clerkId: string, accept: boolean) =>
        as(t, clerkId).mutation(api.tournamentSquads.respondInvitation, { squadId, accept });

      if (squad === 0) {
        // Main player 4 rejects; PIC replaces them; the replacement accepts.
        for (const slot of [1, 2, 3, 5]) await respond(`b-s0p${slot}`, true);
        await respond("b-s0p4", false);
        await expect(as(t, pic).mutation(api.tournamentSquads.finalize, { squadId })).rejects.toThrow();
        const roster = [...mains(0).slice(0, 4), profile["b-replacement"]];
        await as(t, pic).mutation(api.tournamentSquads.submit, {
          tournamentId,
          squadId,
          name: "Clash Squad 1",
          logoStorageId: await uploadedLogo(t),
          playerProfileIds: roster,
          substituteProfileIds: sub(0),
        });
        await respond("b-replacement", true);
        await expect(respond("b-s0p4", true)).rejects.toThrow();
      } else {
        for (const slot of [1, 2, 3, 4, 5]) await respond(`b-s${squad}p${slot}`, true);
      }
      const finalized = await as(t, pic).mutation(api.tournamentSquads.finalize, { squadId });
      expect(finalized.status).toBe("pending");
    }

    // Admin: reject squad 9 with a reason, approve the other 8.
    await t.mutation(api.tournamentSquads.review, { adminToken: ADMIN, squadId: squadIds[8], decision: "reject", reason: "Fixture: slot penuh" });
    for (const squadId of squadIds.slice(0, 8)) {
      await t.mutation(api.tournamentSquads.review, { adminToken: ADMIN, squadId, decision: "approve" });
    }
    const adminList = await t.query(api.tournamentSquads.listAdmin, { adminToken: ADMIN, tournamentId });
    expect(adminList.approvedCount).toBe(8);
    const squad0 = await as(t, "b-replacement").query(api.tournamentSquads.getMine, { tournamentId });
    expect(squad0.squad).toMatchObject({ name: "Clash Squad 1", status: "approved" });
    expect(squad0.squad.players).toHaveLength(5);
    expect(squad0.squad.substitutes).toHaveLength(1);
    expect((await as(t, "b-s0p4").query(api.tournamentSquads.getMine, { tournamentId })).squad).toBeNull();

    await t.mutation(api.tournaments.transition, { adminToken: ADMIN, tournamentId, event: "close_registration" });
    const participants = await selected(t, tournamentId);
    expect(participants).toHaveLength(8);
    expect(participants.every((p) => p.avatarUrl)).toBe(true);

    // Groups: 2 x 4, 12 BO1 matches.
    const strength = strengthOf(participants);
    const [groups, playoff] = await stagesOf(t, tournamentId);
    const groupPreview = await applyStage(t, tournamentId, groups._id);
    expect(groupPreview.groups.map((g: any) => g.participantIds.length)).toEqual([4, 4]);
    await publishAndStartFirstStage(t, tournamentId, groups._id);
    const groupMatches = await playStage(t, groups._id, strength);
    expect(groupMatches).toHaveLength(12);
    expect(groupMatches.every((m) => m.bestOf === 1 && m.status === "finished")).toBe(true);

    // Crossover BO3 semifinals (A1-B2, B1-A2) and BO5 grand final.
    const advancement = await advanceAndStart(t, tournamentId, groups._id, playoff._id);
    const rankOf = (group: string, rank: number) =>
      String(advancement.standings.find((r: any) => r.group === group && r.rank === rank).participantId);
    const [groupA, groupB] = groupPreview.groups.map((g: any) => g.name);
    const before = await stageMatches(t, playoff._id);
    const semis = before.filter((m) => m.nextMatchKey);
    expect(semis.map((m) => m.bestOf)).toEqual([3, 3]);
    expect(before.find((m) => !m.nextMatchKey)?.bestOf).toBe(5);
    expect(semis.map((m) => [String(m.participantAId), String(m.participantBId)].sort().join(":")).sort()).toEqual(
      [
        [rankOf(groupA, 1), rankOf(groupB, 2)].sort().join(":"),
        [rankOf(groupB, 1), rankOf(groupA, 2)].sort().join(":"),
      ].sort(),
    );
    const playoffMatches = await playStage(t, playoff._id, strength);
    expect(playoffMatches.filter((m) => m.status === "finished")).toHaveLength(3);
    const done = await t.run((ctx) => ctx.db.get(tournamentId));
    expect(done?.status).toBe("completed");
    const final = playoffMatches.find((m) => !m.nextMatchKey)!;
    expect(final.winnerParticipantId).toBe(done!.championParticipantId);

    // Member-readable squad and match data.
    const bracket = await expectMemberBracketEqualsAdmin(t, tournamentId, event.roomCode, "b-s3p2");
    expect(bracket.matches).toHaveLength(15);
    expect(bracket.participants.map((p: any) => p.displayName).sort()).toEqual(
      Array.from({ length: 8 }, (_, i) => `Clash Squad ${i + 1}`).sort(),
    );
    await expect(as(t, "b-s3p2").query(api.roomTournamentSummary.getForRoom, { roomId: event.roomId })).resolves.toMatchObject({
      tournamentStatus: "completed",
      registrationPolicy: "squad_v1",
    });
    expect((await as(t, "b-s3p2").query(api.tournamentSquads.getMine, { tournamentId })).squad).toMatchObject({
      name: "Clash Squad 4",
      status: "approved",
    });

    // Cleanup through the real event purge: zero event-owned rows left. auditLogs are kept
    // by design (event_purge_handlers.ts: audit logs, profiles, storage are never purged).
    await t.mutation(api.tournaments.trashEvent, { adminToken: ADMIN, roomId: event.roomId });
    const purgePreview = await t.query(api.tournaments.previewEventPurge, { adminToken: ADMIN, roomId: event.roomId });
    expect(purgePreview).toMatchObject({ canPurge: true, counts: { squads: 9, matches: 15 } });
    await t.mutation(api.tournaments.purgeEvent, { adminToken: ADMIN, roomId: event.roomId, previewToken: purgePreview.previewToken });

    const leftovers = await t.run(async (ctx) => {
      const ids = new Set<string>([String(event.roomId), String(tournamentId), ...squadIds.map(String)]);
      const hits: string[] = [];
      for (const table of Object.keys(schema.tables).filter((name) => name !== "auditLogs")) {
        for (const row of await ctx.db.query(table as any).collect()) {
          const refs = [row._id, row.roomId, row.tournamentId, row.squadId].map(String);
          if (refs.some((ref) => ids.has(ref))) hits.push(`${table}:${row._id}`);
        }
      }
      return hits;
    });
    expect(leftovers).toEqual([]);
    const audit = await t.run((ctx) => ctx.db.query("auditLogs").collect());
    expect(audit.some((row) => String(row.roomId) === String(event.roomId))).toBe(true);
    // Member accounts survive the purge.
    expect(await t.run((ctx) => ctx.db.get(profile["b-s3p2"]))).not.toBeNull();
  }, 180_000);
});
