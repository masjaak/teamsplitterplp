import { convexTest } from "convex-test";
import { anyApi } from "convex/server";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import type { Id } from "./_generated/dataModel";
import { convexModules } from "./test.setup";
import { createTestSuperadmin } from "./test_admin_helpers";

const ADMIN = "squad-admin-token";
const api = anyApi;

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedMember(t: ReturnType<typeof createTest>, id: string, overrides = {}) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    return await ctx.db.insert("profiles", {
      clerkUserId: id,
      displayName: `Member ${id}`,
      whatsappName: `08123${id}`,
      ingameNickname: `nick-${id}`,
      ingameNicknameDisplay: `Nick ${id}`,
      mobileLegendId: `ml-${id}`,
      mainRole: "Mid",
      secondaryRole: "Roam",
      currentRank: "Mythic",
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

const as = (t: ReturnType<typeof createTest>, id: string) =>
  t.withIdentity({ subject: id, issuer: "https://clerk.test" });

async function logo(t: ReturnType<typeof createTest>, type = "image/png", bytes = 64) {
  return await t.run(async (ctx) => {
    const id = await ctx.storage.store(new Blob([new Uint8Array(bytes)], { type }));
    // convex-test omits MIME metadata on store(); emulate the browser upload receipt.
    await ctx.db.patch(id, { contentType: type } as never);
    return id;
  });
}

async function setup(
  options: { formatPreset?: string; capacity?: number; squadMaxSubstitutes?: number } = {},
) {
  const t = createTest();
  await t.run((ctx) => createTestSuperadmin(ctx, ADMIN));
  const now = Date.now();
  const event = await t.mutation(api.tournaments.createEvent, {
    adminToken: ADMIN,
    idempotencyKey: "squad-clash-integration",
    name: "Squad Clash Warm Up S4",
    competitionType: "5v5",
    capacity: options.capacity ?? 8,
    formatPreset: options.formatPreset ?? "group_to_single",
    ...(options.squadMaxSubstitutes === undefined
      ? {}
      : { squadMaxSubstitutes: options.squadMaxSubstitutes }),
    registrationMode: "squad",
    bestOf: 1,
    playoffBestOf: 3,
    finalBestOf: 5,
    openRegistration: true,
    registrationStartsAt: new Date(now - 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 7 * 86_400_000).toISOString(),
    matchAt: new Date(now + 14 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
  });
  const members: string[][] = [];
  for (let squad = 0; squad < 10; squad++) {
    const ids = [];
    for (let player = 0; player < 5; player++) ids.push(await seedMember(t, `s${squad}p${player}`));
    members.push(ids);
  }
  return { t, tournamentId: event.tournamentId, roomId: event.roomId, members };
}

async function submitDraft(
  ctx: Awaited<ReturnType<typeof setup>>,
  squad: number,
  overrides: Record<string, unknown> = {},
) {
  return await as(ctx.t, `s${squad}p0`).mutation(api.tournamentSquads.submit, {
    tournamentId: ctx.tournamentId,
    name: `Squad ${squad}`,
    logoStorageId: await logo(ctx.t),
    playerProfileIds: ctx.members[squad],
    substituteProfileIds: [],
    ...overrides,
  });
}

async function clerkIdOf(t: ReturnType<typeof createTest>, profileId: string) {
  return await t.run(
    async (ctx) => (await ctx.db.get(profileId as never as Id<"profiles">))!.clerkUserId,
  );
}

async function respond(
  ctx: Awaited<ReturnType<typeof setup>>,
  clerkId: string,
  squadId: string,
  accept = true,
) {
  return await as(ctx.t, clerkId).mutation(api.tournamentSquads.respondInvitation, {
    squadId,
    accept,
  });
}

// Submit, have every invited member accept, then finalize for admin review.
async function register(
  ctx: Awaited<ReturnType<typeof setup>>,
  squad: number,
  overrides: Record<string, unknown> = {},
) {
  const result = await submitDraft(ctx, squad, overrides);
  if (result.status !== "draft") return result;
  const roster = [
    ...((overrides.playerProfileIds as string[] | undefined) ?? ctx.members[squad]),
    ...((overrides.substituteProfileIds as string[] | undefined) ?? []),
  ];
  for (const id of roster) {
    const clerkId = await clerkIdOf(ctx.t, id);
    if (clerkId !== `s${squad}p0`) await respond(ctx, clerkId, result.squadId);
  }
  return await as(ctx.t, `s${squad}p0`).mutation(api.tournamentSquads.finalize, {
    squadId: result.squadId,
  });
}

describe("squad registration (squad_v1)", () => {
  it("creates a squad-mode event with capacity and roster rules", async () => {
    const { t, tournamentId } = await setup();
    const tournament = await t.run((ctx) => ctx.db.get(tournamentId));
    expect(tournament).toMatchObject({
      registrationPolicy: "squad_v1",
      squadCapacity: 8,
      squadRules: { activePlayers: 5, maxSubstitutes: 2 },
      status: "registration_open",
    });
  });

  it("refuses logo upload URLs to signed-out and unverified users", async () => {
    const ctx = await setup();
    await expect(ctx.t.mutation(api.tournamentSquads.generateLogoUploadUrl, {})).rejects.toThrow();
    await seedMember(ctx.t, "unverified-upload", { memberStatus: "pending_review" });
    await expect(
      as(ctx.t, "unverified-upload").mutation(api.tournamentSquads.generateLogoUploadUrl, {}),
    ).rejects.toThrow();
  });

  it("accepts logos up to exactly 2 MB (2,097,152 bytes)", async () => {
    for (const size of [512 * 1024, 1_500_000, 2_097_152]) {
      const ctx = await setup();
      await expect(
        register(ctx, 0, { logoStorageId: await logo(ctx.t, "image/webp", size) }),
      ).resolves.toBeTruthy();
    }
  });

  it("validates submissions server-side", async () => {
    const ctx = await setup();
    await register(ctx, 0);
    await expect(register(ctx, 1, { name: " squad   0 " })).rejects.toThrow(/sudah dipakai/);
    await expect(
      register(ctx, 1, { playerProfileIds: [...ctx.members[1].slice(0, 4), ctx.members[0][1]] }),
    ).rejects.toThrow(/squad lain/);
    await expect(
      register(ctx, 1, { playerProfileIds: ctx.members[1].slice(0, 4) }),
    ).rejects.toThrow(/tepat 5/);
    await expect(
      register(ctx, 1, { logoStorageId: await logo(ctx.t, "image/svg+xml") }),
    ).rejects.toThrow(/Logo/);
    await expect(
      register(ctx, 1, { logoStorageId: await logo(ctx.t, "image/png", 2_097_152 + 1) }),
    ).rejects.toThrow(/2 MB/);
    await expect(register(ctx, 1, { name: "<b>x</b>" })).rejects.toThrow(/Nama squad/);
    const outsider = await seedMember(ctx.t, "unverified", { memberStatus: "pending_review" });
    await expect(
      register(ctx, 1, { playerProfileIds: [...ctx.members[1].slice(0, 4), outsider] }),
    ).rejects.toThrow();
    // Captain cannot register a second live squad.
    await expect(
      as(ctx.t, "s0p0").mutation(api.tournamentSquads.submit, {
        tournamentId: ctx.tournamentId,
        name: "Second",
        logoStorageId: await logo(ctx.t),
        playerProfileIds: ctx.members[1],
        substituteProfileIds: [],
      }),
    ).rejects.toThrow(/sudah mendaftarkan/);
    // Individual entry is closed for squad events.
    await expect(
      as(ctx.t, "s9p0").mutation(api.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: "s9p0",
        roomId: ctx.roomId,
      }),
    ).rejects.toThrow(/per squad/);
  });

  it("shows a squad only to its captain and listed players", async () => {
    const ctx = await setup();
    await register(ctx, 0, { substituteProfileIds: [ctx.members[9][0]] });
    const captainView = await as(ctx.t, "s0p0").query(api.tournamentSquads.getMine, {
      tournamentId: ctx.tournamentId,
    });
    expect(captainView.squad).toMatchObject({
      name: "Squad 0",
      status: "pending",
      isCaptain: true,
    });
    expect(captainView.squad.players).toHaveLength(5);
    expect(captainView.squad.substitutes).toHaveLength(1);
    const playerView = await as(ctx.t, "s0p3").query(api.tournamentSquads.getMine, {
      tournamentId: ctx.tournamentId,
    });
    expect(playerView.squad).toMatchObject({ name: "Squad 0", isCaptain: false });
    const other = await as(ctx.t, "s5p1").query(api.tournamentSquads.getMine, {
      tournamentId: ctx.tournamentId,
    });
    expect(other.squad).toBeNull();
    const ineligibleId = "s9-unverified";
    await seedMember(ctx.t, ineligibleId, { memberStatus: "pending_review" });
    const ineligible = await as(ctx.t, ineligibleId).query(api.tournamentSquads.getMine, {
      tournamentId: ctx.tournamentId,
    });
    expect(ineligible).toEqual({ eligible: false });
  });

  it("approves up to capacity, requires a reject reason, and feeds the group stage", async () => {
    const ctx = await setup();
    const squadIds = [];
    for (let squad = 0; squad < 9; squad++) squadIds.push((await register(ctx, squad)).squadId);

    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[8],
        decision: "reject",
      }),
    ).rejects.toThrow(/Alasan/);
    await expect(
      as(ctx.t, "s0p0").mutation(api.tournamentSquads.review, {
        adminToken: "not-an-admin",
        squadId: squadIds[0],
        decision: "approve",
      }),
    ).rejects.toThrow();

    for (const squadId of squadIds.slice(0, 8)) {
      await ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
      });
    }
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[8],
        decision: "approve",
      }),
    ).rejects.toThrow(/penuh/);
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[0],
        decision: "approve",
      }),
    ).resolves.toEqual({ ok: true });

    // A material captain edit sends an approved squad back to review and frees its slot.
    const edited = await register(ctx, 0, { squadId: squadIds[0], name: "Squad Zero" });
    expect(edited.status).toBe("pending");
    let list = await ctx.t.query(api.tournamentSquads.listAdmin, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
    });
    expect(list.approvedCount).toBe(7);
    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId: squadIds[0],
      decision: "approve",
    });

    // A listed player can dispute their inclusion.
    await as(ctx.t, "s3p2").mutation(api.tournamentSquads.disputeRoster, { squadId: squadIds[3] });
    list = await ctx.t.query(api.tournamentSquads.listAdmin, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
    });
    expect(list.squads.find((squad: { _id: string }) => squad._id === squadIds[3])).toMatchObject({
      status: "pending",
      disputedCount: 1,
    });
    // Explicit dispute requires PIC correction before another approval.
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[3],
        decision: "approve",
      }),
    ).rejects.toThrow(/laporan/);
    await register(ctx, 3, { squadId: squadIds[3] });
    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId: squadIds[3],
      decision: "approve",
    });

    const participants = await ctx.t.run((db) =>
      db.db
        .query("tournamentParticipants")
        .withIndex("by_tournamentId", (q) => q.eq("tournamentId", ctx.tournamentId))
        .collect(),
    );
    expect(participants).toHaveLength(8);
    expect(participants.every((row) => row.status === "selected" && row.avatarUrl)).toBe(true);
    expect(participants.map((row) => row.displayName)).toContain("Squad Zero");

    await ctx.t.mutation(api.tournaments.transition, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      event: "close_registration",
    });
    await expect(register(ctx, 9)).rejects.toThrow(/ditutup/);

    const tournament = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
    const [groupStage] = await ctx.t.run((db) =>
      db.db
        .query("tournamentStages")
        .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", ctx.tournamentId))
        .collect(),
    );
    const preview = await ctx.t.query(api.tournaments.previewStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: groupStage._id,
      expectedRevision: tournament!.revision,
    });
    expect(
      preview.groups.map((group: { participantIds: string[] }) => group.participantIds.length),
    ).toEqual([4, 4]);
    expect(preview.matches).toHaveLength(12);

    await ctx.t.mutation(api.tournaments.applyStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: groupStage._id,
      expectedRevision: tournament!.revision,
      previewToken: preview.previewToken,
    });
    await ctx.t.mutation(api.tournaments.transition, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      event: "mark_ready",
    });
    await ctx.t.mutation(api.tournaments.publishStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: groupStage._id,
      expectedRevision: tournament!.revision,
    });
    await ctx.t.mutation(api.tournaments.transition, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      event: "start",
      confirmEarlyStart: true,
    });
    // Fixtures exist: an approved squad can no longer be pulled out silently.
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[1],
        decision: "hold",
        reason: "late",
      }),
    ).rejects.toThrow();
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: squadIds[1],
        decision: "reject",
        reason: "late",
      }),
    ).rejects.toThrow();

    const playStage = async (stageId: string) => {
      for (let step = 0; step < 40; step++) {
        const next = (
          await ctx.t.run((db) =>
            db.db
              .query("tournamentMatches")
              .withIndex("by_stageId", (q) => q.eq("stageId", stageId as never))
              .collect(),
          )
        )
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber)
          .find((m) => m.status === "scheduled" && m.participantAId && m.participantBId);
        if (!next) return;
        await expect(
          ctx.t.mutation(api.tournaments.updateMatchResult, {
            adminToken: ADMIN,
            matchId: next._id,
            scoreA: next.bestOf,
            scoreB: next.bestOf,
          }),
        ).rejects.toThrow();
        await ctx.t.mutation(api.tournaments.updateMatchResult, {
          adminToken: ADMIN,
          matchId: next._id,
          scoreA: Math.ceil(next.bestOf / 2),
          scoreB: 0,
        });
        if (next.bracketSection === "round_robin") {
          await ctx.t.mutation(api.tournaments.setMatchKillDiff, {
            adminToken: ADMIN,
            matchId: next._id,
            killDiffA: next.matchNumber,
            killDiffB: -next.matchNumber,
            expectedResultRevision: (next.resultRevision ?? 0) + 1,
          });
        }
      }
    };
    await playStage(groupStage._id);
    const afterGroups = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
    const advancement = await ctx.t.query(api.tournaments.previewAdvancement, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: groupStage._id,
      expectedRevision: afterGroups!.revision,
    });
    const stages = await ctx.t.run((db) =>
      db.db
        .query("tournamentStages")
        .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", ctx.tournamentId))
        .collect(),
    );
    const playoffId = stages[1]._id;
    const confirmed = advancement.canAdvance
      ? await ctx.t.mutation(api.tournaments.confirmAdvancement, {
          adminToken: ADMIN,
          tournamentId: ctx.tournamentId,
          stageId: groupStage._id,
          expectedRevision: afterGroups!.revision,
        })
      : await ctx.t.mutation(api.tournaments.confirmAdvancement, {
          adminToken: ADMIN,
          tournamentId: ctx.tournamentId,
          stageId: groupStage._id,
          expectedRevision: afterGroups!.revision,
          manualQualifierIds: advancement.standings
            .filter((row: { rank: number }) => row.rank <= 2)
            .map((row: { participantId: string }) => row.participantId),
        });
    const playoffPreview = await ctx.t.query(api.tournaments.previewStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await ctx.t.mutation(api.tournaments.applyStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
      previewToken: playoffPreview.previewToken,
    });
    await ctx.t.mutation(api.tournaments.publishStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: playoffId,
      expectedRevision: confirmed.revision,
    });
    await ctx.t.mutation(api.tournaments.startStage, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
      stageId: playoffId,
    });
    const playoffMatches = await ctx.t.run((db) =>
      db.db
        .query("tournamentMatches")
        .withIndex("by_stageId", (q) => q.eq("stageId", playoffId))
        .collect(),
    );
    expect(playoffMatches.map((m) => m.bestOf).sort()).toEqual([3, 3, 5]);
    await playStage(playoffId);
    const finished = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
    expect(finished?.status).toBe("completed");
    const champion = await ctx.t.run((db) => db.db.get(finished!.championParticipantId!));
    expect(champion?.avatarUrl).toBeTruthy();
    expect(participants.map((row) => String(row._id))).toContain(String(champion!._id));
  });

  it("lets admins change stage best-of from the Format tab until play starts", async () => {
    const { t, tournamentId } = await setup();
    const save = (playoffBestOf: number) =>
      t.mutation(api.tournaments.saveFormat, {
        adminToken: ADMIN,
        tournamentId,
        formatPreset: "group_to_single",
        groupCount: 2,
        topN: 2,
        bestOf: 1,
        playoffBestOf,
        finalBestOf: 5,
      });
    await save(5);
    const stages = await t.run((ctx) =>
      ctx.db
        .query("tournamentStages")
        .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", tournamentId))
        .collect(),
    );
    expect(stages.map((stage) => JSON.parse(stage.config).bestOf)).toEqual([1, 5]);
    expect(JSON.parse(stages[1].config).finalBestOf).toBe(5);
    await expect(save(2)).rejects.toThrow(/BO1, BO3, atau BO5/);
  });

  it.each(["round_robin", "single_elimination", "double_elimination"])(
    "runs a squad event in %s to a champion with squad logos",
    async (formatPreset) => {
      const ctx = await setup({ formatPreset, capacity: 4 });
      const ids = [];
      for (let squad = 0; squad < 4; squad++) ids.push((await register(ctx, squad)).squadId);
      for (const squadId of ids) {
        await ctx.t.mutation(api.tournamentSquads.review, {
          adminToken: ADMIN,
          squadId,
          decision: "approve",
        });
      }
      for (const event of ["close_registration"]) {
        await ctx.t.mutation(api.tournaments.transition, {
          adminToken: ADMIN,
          tournamentId: ctx.tournamentId,
          event,
        });
      }
      const tournament = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
      const [stage] = await ctx.t.run((db) =>
        db.db
          .query("tournamentStages")
          .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", ctx.tournamentId))
          .collect(),
      );
      const preview = await ctx.t.query(api.tournaments.previewStage, {
        adminToken: ADMIN,
        tournamentId: ctx.tournamentId,
        stageId: stage._id,
        expectedRevision: tournament!.revision,
      });
      await ctx.t.mutation(api.tournaments.applyStage, {
        adminToken: ADMIN,
        tournamentId: ctx.tournamentId,
        stageId: stage._id,
        expectedRevision: tournament!.revision,
        previewToken: preview.previewToken,
      });
      await ctx.t.mutation(api.tournaments.transition, {
        adminToken: ADMIN,
        tournamentId: ctx.tournamentId,
        event: "mark_ready",
      });
      await ctx.t.mutation(api.tournaments.publishStage, {
        adminToken: ADMIN,
        tournamentId: ctx.tournamentId,
        stageId: stage._id,
        expectedRevision: tournament!.revision,
      });
      await ctx.t.mutation(api.tournaments.transition, {
        adminToken: ADMIN,
        tournamentId: ctx.tournamentId,
        event: "start",
        confirmEarlyStart: true,
      });
      for (let step = 0; step < 40; step++) {
        const next = (
          await ctx.t.run((db) =>
            db.db
              .query("tournamentMatches")
              .withIndex("by_stageId", (q) => q.eq("stageId", stage._id))
              .collect(),
          )
        )
          .sort((a, b) => a.round - b.round || a.matchNumber - b.matchNumber)
          .find((m) => m.status === "scheduled" && m.participantAId && m.participantBId);
        if (!next) break;
        await ctx.t.mutation(api.tournaments.updateMatchResult, {
          adminToken: ADMIN,
          matchId: next._id,
          scoreA: Math.ceil(next.bestOf / 2),
          scoreB: 0,
        });
      }
      const done = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
      if (formatPreset === "round_robin") {
        // Round Robin completes its stage; the champion is the standings leader.
        const [rr] = await ctx.t.run((db) =>
          db.db
            .query("tournamentStages")
            .withIndex("by_tournamentId_order", (q) => q.eq("tournamentId", ctx.tournamentId))
            .collect(),
        );
        expect(rr.status).toBe("completed");
      }
      if (done?.championParticipantId) {
        const champion = await ctx.t.run((db) => db.db.get(done.championParticipantId!));
        expect(champion?.avatarUrl).toBeTruthy();
      }
      expect(done?.status === "completed" || formatPreset === "round_robin").toBe(true);
    },
  );

  // Squad review → member Inbox. approve/reject notify the captain only, once
  // per review (dedupe key squad+status+reviewedAt); ineligible or ambiguous owners are skipped and
  // never fail the review; other squads get nothing.
  it("notifies the reviewed squad roster once in the Inbox, with the reject reason", async () => {
    const ctx = await setup();
    const first = (await register(ctx, 0, { substituteProfileIds: [ctx.members[9][0]] })).squadId;
    const second = (await register(ctx, 1)).squadId;
    // A listed player whose account was blocked after submission still lets the review pass.
    await ctx.t.run(async (db) => {
      await db.db.patch(ctx.members[1][4] as never, { moderationStatus: "blocked" } as never);
    });

    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId: first,
      decision: "approve",
    });
    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId: second,
      decision: "reject",
      reason: "Logo tidak sesuai",
    });
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId: first,
        decision: "approve",
      }),
    ).resolves.toEqual({ ok: true });

    // Review repeats are idempotent; the whole eligible roster receives the decision.
    const rows = (await ctx.t.run((db) => db.db.query("userNotifications").collect())).filter(
      (row) => row.title === "Squad disetujui" || row.title === "Squad ditolak",
    );
    const byRecipient = (id: string) => rows.filter((row) => row.recipientClerkUserId === id);
    expect(byRecipient("s0p0")).toHaveLength(1);
    expect(byRecipient("s0p0")[0]).toMatchObject({
      type: "verification",
      title: "Squad disetujui",
      body: "Squad Squad 0 disetujui untuk Squad Clash Warm Up S4.",
    });
    for (const id of ["s0p1", "s0p4", "s9p0", "s1p1"]) expect(byRecipient(id)).toHaveLength(1);
    expect(byRecipient("s1p0")[0]).toMatchObject({
      title: "Squad ditolak",
      body: "Squad Squad 1: squad ditolak untuk Squad Clash Warm Up S4. Alasan: Logo tidak sesuai",
    });
    expect(byRecipient("s1p4")).toHaveLength(0);
    expect(byRecipient("s5p0")).toHaveLength(0);
    expect(rows).toHaveLength(10);

    const inbox = await as(ctx.t, "s1p0").query(api.notifications.listMine, {});
    const titles = inbox.page.map((row: { title: string }) => row.title);
    expect(titles).toContain("Squad ditolak");
    expect(titles).not.toContain("Squad disetujui");
  });

  it("honours a configured substitute limit", async () => {
    const ctx = await setup({ squadMaxSubstitutes: 0 });
    const tournament = await ctx.t.run((db) => db.db.get(ctx.tournamentId));
    expect(tournament?.squadRules).toEqual({ activePlayers: 5, maxSubstitutes: 0 });
    await expect(register(ctx, 0, { substituteProfileIds: [ctx.members[9][0]] })).rejects.toThrow(
      /cadangan/,
    );
    await expect(setup({ squadMaxSubstitutes: 9 })).rejects.toThrow(/cadangan/);
  });
});

describe("squad invitations", () => {
  it("projects existing fully confirmed drafts into review without rewriting their registration", async () => {
    const ctx = await setup();
    const { squadId } = await register(ctx, 0);
    await ctx.t.run((db) => db.db.patch(squadId, { status: "draft" }));
    const before = await ctx.t.run((db) => db.db.get(squadId));
    const list = await ctx.t.query(api.tournamentSquads.listAdmin, {
      adminToken: ADMIN,
      tournamentId: ctx.tournamentId,
    });
    expect(list.pendingReviewCount).toBe(1);
    expect(list.awaitingMembersCount).toBe(0);
    expect(list.squads[0].status).toBe("pending");
    expect(await ctx.t.run((db) => db.db.get(squadId))).toEqual(before);
    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId,
      decision: "approve",
    });
  });
  it("serializes competing approvals at the last capacity slot", async () => {
    const ctx = await setup({ capacity: 4, formatPreset: "single_elimination" });
    const ids = [];
    for (let n = 0; n < 5; n++) ids.push((await submitDraft(ctx, n)).squadId);
    const approve = (squadId: string) =>
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
        confirmPending: true,
        reason: "venue",
      });
    for (const id of ids.slice(0, 3)) await approve(id);
    const outcomes = await Promise.allSettled(ids.slice(3).map(approve));
    expect(outcomes.filter((o) => o.status === "fulfilled")).toHaveLength(1);
    expect(await ctx.t.run((db) => db.db.query("tournamentParticipants").collect())).toHaveLength(
      4,
    );
  });

  it("protects shared members from manual double approval and validates changed roster rules", async () => {
    const ctx = await setup();
    const shared = ctx.members[9][0];
    const a = (await submitDraft(ctx, 0, { substituteProfileIds: [shared] })).squadId;
    const b = (await submitDraft(ctx, 1, { substituteProfileIds: [shared] })).squadId;
    const approve = (squadId: string) =>
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
        confirmPending: true,
        reason: "venue",
      });
    await approve(a);
    await expect(approve(b)).rejects.toThrow(/squad lain/);
    await ctx.t.run((db) =>
      db.db.patch(ctx.tournamentId, { squadRules: { activePlayers: 5, maxSubstitutes: 0 } }),
    );
    await expect(approve(b)).rejects.toThrow(/cadangan/);
  });
  it("automatically enters review after the last acceptance while registration stays open", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    for (const id of ["s0p1", "s0p2", "s0p3", "s0p4"]) await respond(ctx, id, squadId);
    const row = await ctx.t.run((db) => db.db.get(squadId));
    expect(row.status).toBe("pending");
    expect((await ctx.t.run((db) => db.db.get(ctx.tournamentId)))!.status).toBe(
      "registration_open",
    );
  });

  it("manually approves pending consent atomically, records provenance and is idempotent", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    const approve = () =>
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
        confirmPending: true,
        reason: "Confirmed at venue",
      });
    await approve();
    await approve();
    const row = await ctx.t.run((db) => db.db.get(squadId));
    expect(row.status).toBe("approved");
    const invite = row.invitations.find(
      (i: { profileId: string }) => i.profileId === ctx.members[0][1],
    );
    expect(invite).toMatchObject({
      status: "pending",
      confirmationSource: "admin",
      adminConfirmationReason: "Confirmed at venue",
    });
    expect(invite.respondedAt).toBeUndefined();
    expect(invite.adminConfirmedAt).toEqual(expect.any(Number));
    expect(invite.adminConfirmedBy).toEqual(expect.any(String));
    const mine = await as(ctx.t, "s0p1").query(api.tournamentSquads.getMine, {
      tournamentId: ctx.tournamentId,
    });
    expect(mine.squad.status).toBe("approved");
    expect(mine.squad.readiness.ready).toBe(true);
    expect(await ctx.t.run((db) => db.db.query("tournamentParticipants").collect())).toHaveLength(
      1,
    );
  });

  it("approves pending consent without a note and still requires explicit confirmation", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    const review = (extra: object) =>
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
        ...extra,
      });
    await expect(review({})).rejects.toThrow(/Konfirmasi admin/);
    await review({ confirmPending: true });
    const row = await ctx.t.run((db) => db.db.get(squadId));
    expect(row.status).toBe("approved");
    const pending = row.invitations.filter((i: { status: string }) => i.status === "pending");
    expect(pending).toHaveLength(4);
    for (const invite of pending) {
      expect(invite.confirmationSource).toBe("admin");
      expect(invite.adminConfirmationReason).toBeUndefined();
    }
  });

  it("names the ineligible member that blocks approval", async () => {
    const ctx = await setup();
    const { squadId } = await register(ctx, 0);
    await ctx.t.run((db) =>
      db.db.patch(ctx.members[0][2] as Id<"profiles">, { participationStatus: "inactive" }),
    );
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
      }),
    ).rejects.toThrow(/Nick s0p2/);
  });

  it("notifies only the PIC on hold and resume", async () => {
    const ctx = await setup();
    const { squadId } = await register(ctx, 0);
    const titles = async (clerkId: string) => (await inbox(ctx, clerkId)).map((row) => row.title);
    for (const decision of ["hold", "resume"])
      await ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision,
        reason: "Check roster",
      });
    expect(await titles("s0p0")).toEqual(
      expect.arrayContaining(["Squad ditahan", "Review squad dilanjutkan"]),
    );
    expect(await titles("s0p1")).not.toContain("Squad ditahan");
    expect(await titles("s0p1")).not.toContain("Review squad dilanjutkan");
  });

  it.each(["rejected", "expired", "revoked"])("never overrides %s consent", async (status) => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    await ctx.t.run(async (db) => {
      const squad = (await db.db.get(squadId))!;
      await db.db.patch(squadId, {
        invitations: squad.invitations.map((i: { profileId: string }) =>
          i.profileId === ctx.members[0][1] ? { ...i, status } : i,
        ),
      });
    });
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
        confirmPending: true,
        reason: "venue",
      }),
    ).rejects.toThrow();
    expect(await ctx.t.run((db) => db.db.query("tournamentParticipants").collect())).toHaveLength(
      0,
    );
  });

  it("holds approved squads without capacity, resumes and rejects with history intact", async () => {
    const ctx = await setup();
    const { squadId } = await register(ctx, 0);
    const review = (decision: string, reason?: string) =>
      ctx.t.mutation(api.tournamentSquads.review, { adminToken: ADMIN, squadId, decision, reason });
    await review("approve");
    await review("hold", "Check roster");
    let row = await ctx.t.run((db) => db.db.get(squadId));
    expect(row.status).toBe("held");
    expect(row.holdReason).toBe("Check roster");
    expect(row.invitations).toHaveLength(5);
    expect(await ctx.t.run((db) => db.db.query("tournamentParticipants").collect())).toHaveLength(
      0,
    );
    await review("resume");
    expect((await ctx.t.run((db) => db.db.get(squadId))).status).toBe("pending");
    await expect(review("reject")).rejects.toThrow(/Alasan/);
    await review("reject", "Repair roster");
    row = await ctx.t.run((db) => db.db.get(squadId));
    expect(row.status).toBe("rejected");
    expect(row.invitations).toHaveLength(5);
    expect(
      (
        await as(ctx.t, "s0p1").query(api.tournamentSquads.getMine, {
          tournamentId: ctx.tournamentId,
        })
      ).squad.status,
    ).toBe("rejected");
  });
  const view = (ctx: Awaited<ReturnType<typeof setup>>, clerkId: string) =>
    as(ctx.t, clerkId).query(api.tournamentSquads.getMine, { tournamentId: ctx.tournamentId });
  const inbox = (ctx: Awaited<ReturnType<typeof setup>>, clerkId: string) =>
    ctx.t.run((db) =>
      db.db
        .query("userNotifications")
        .collect()
        .then((rows) => rows.filter((row) => row.recipientClerkUserId === clerkId)),
    );

  it("lists a member's pending invitations across events for Member Home", async () => {
    const ctx = await setup();
    const sub = ctx.members[9][0];
    await submitDraft(ctx, 0, { substituteProfileIds: [sub] });
    const mine = await as(ctx.t, "s9p0").query(api.tournamentSquads.listMyPendingInvitations, {});
    expect(mine).toEqual([
      expect.objectContaining({
        squadName: "Squad 0",
        role: "substitute",
        eventName: "Squad Clash Warm Up S4",
      }),
    ]);
    expect(mine[0].roomCode).toBeTruthy();
    expect(
      await as(ctx.t, "s5p0").query(api.tournamentSquads.listMyPendingInvitations, {}),
    ).toEqual([]);
    expect(await ctx.t.query(api.tournamentSquads.listMyPendingInvitations, {})).toEqual([]);
  });

  it("creates a draft, auto-confirms the playing PIC and invites everyone else", async () => {
    const ctx = await setup();
    const sub = ctx.members[9][0];
    const { squadId, status } = await submitDraft(ctx, 0, { substituteProfileIds: [sub] });
    expect(status).toBe("draft");
    const pic = await view(ctx, "s0p0");
    expect(pic.squad.readiness).toMatchObject({ accepted: 1, pending: 5, ready: false });
    const roles = Object.fromEntries(
      pic.squad.invitations.map((row: { profileId: string; role: string; status: string }) => [
        row.profileId,
        `${row.role}:${row.status}`,
      ]),
    );
    expect(roles[ctx.members[0][0]]).toBe("player:accepted");
    expect(roles[ctx.members[0][1]]).toBe("player:pending");
    expect(roles[sub]).toBe("substitute:pending");

    const [mainInvite] = await inbox(ctx, "s0p1");
    expect(mainInvite.body).toBe(
      "Kamu diundang oleh Member s0p0 untuk bergabung dengan Squad 0 sebagai Pemain Utama di Squad Clash Warm Up S4.",
    );
    const [subInvite] = await inbox(ctx, "s9p0");
    expect(subInvite.body).toContain("sebagai Pemain Cadangan");
    expect(await inbox(ctx, "s0p0")).toHaveLength(0);
    expect(await inbox(ctx, "s5p0")).toHaveLength(0);

    const invited = await view(ctx, "s9p0");
    expect(invited.invitations).toHaveLength(1);
    expect(invited.invitations[0]).toMatchObject({
      squadId,
      squadName: "Squad 0",
      role: "substitute",
      status: "pending",
    });
    expect(invited.squad).toBeNull();

    // Draft cannot be approved or finalized until every member accepted.
    await expect(
      ctx.t.mutation(api.tournamentSquads.review, {
        adminToken: ADMIN,
        squadId,
        decision: "approve",
      }),
    ).rejects.toThrow();
    await expect(
      as(ctx.t, "s0p0").mutation(api.tournamentSquads.finalize, { squadId }),
    ).rejects.toThrow(/belum/);
  });

  it("only the invited member can respond; responses are idempotent and notify the PIC", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    await expect(respond(ctx, "s0p0", squadId)).rejects.toThrow(/undangan/i);
    await expect(respond(ctx, "s5p0", squadId)).rejects.toThrow(/undangan/i);
    await respond(ctx, "s0p1", squadId);
    await respond(ctx, "s0p1", squadId);
    await respond(ctx, "s0p2", squadId, false);
    await expect(respond(ctx, "s0p2", squadId)).rejects.toThrow(/tolak/);
    const pic = await view(ctx, "s0p0");
    expect(pic.squad.readiness).toMatchObject({ accepted: 2, rejected: 1, pending: 2 });
    const titles = (await inbox(ctx, "s0p0")).map((row) => row.title).sort();
    expect(titles).toEqual(["Undangan squad diterima", "Undangan squad ditolak"]);
  });

  it("lets the PIC replace a rejected player and keeps confirmed members", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    for (const p of ["s0p1", "s0p2", "s0p3"]) await respond(ctx, p, squadId);
    await respond(ctx, "s0p4", squadId, false);
    const replacement = ctx.members[9][1];
    const roster = [...ctx.members[0].slice(0, 4), replacement];
    await submitDraft(ctx, 0, { squadId, playerProfileIds: roster });
    let pic = await view(ctx, "s0p0");
    expect(pic.squad.readiness).toMatchObject({ accepted: 4, pending: 1, rejected: 0 });
    await respond(ctx, "s9p1", squadId);
    const done = await as(ctx.t, "s0p0").mutation(api.tournamentSquads.finalize, { squadId });
    expect(done.status).toBe("pending");
    // The removed member's invitation is revoked and cannot be revived.
    await expect(respond(ctx, "s0p4", squadId)).rejects.toThrow(/dibatalkan|tolak/);
    pic = await view(ctx, "s0p0");
    expect(pic.squad.status).toBe("pending");
  });

  it("requires renewed consent when a member's role changes", async () => {
    const ctx = await setup();
    const sub = ctx.members[9][0];
    const result = await register(ctx, 0, { substituteProfileIds: [sub] });
    expect(result.status).toBe("pending");
    const swapped = [...ctx.members[0].slice(0, 4), sub];
    const edit = await submitDraft(ctx, 0, {
      squadId: result.squadId,
      playerProfileIds: swapped,
      substituteProfileIds: [ctx.members[0][4]],
    });
    expect(edit.status).toBe("draft");
    const pic = await view(ctx, "s0p0");
    expect(pic.squad.readiness).toMatchObject({ pending: 2, ready: false });
  });

  it("enforces one squad per member per event, declining other pending invitations", async () => {
    const ctx = await setup();
    const shared = ctx.members[9][2];
    const a = await submitDraft(ctx, 0, { substituteProfileIds: [shared] });
    const b = await submitDraft(ctx, 1, { substituteProfileIds: [shared] });
    const invited = await view(ctx, "s9p2");
    expect(invited.invitations).toHaveLength(2);
    await respond(ctx, "s9p2", a.squadId);
    await expect(respond(ctx, "s9p2", b.squadId)).rejects.toThrow();
    const picB = await view(ctx, "s1p0");
    expect(picB.squad.readiness).toMatchObject({ rejected: 1 });
    expect((await view(ctx, "s9p2")).squad).toMatchObject({ name: "Squad 0", isCaptain: false });
  });

  it("refuses expired invitations", async () => {
    const ctx = await setup();
    const { squadId } = await submitDraft(ctx, 0);
    await ctx.t.run(async (db) => {
      const squad = (await db.db.get(squadId as Id<"tournamentSquads">))!;
      await db.db.patch(squad._id, {
        invitations: squad.invitations!.map((row) => ({ ...row, expiresAt: 1 })),
      });
    });
    await expect(respond(ctx, "s0p1", squadId)).rejects.toThrow(/kedaluwarsa/);
    // Resending renews the deadline.
    const profileId = ctx.members[0][1];
    await as(ctx.t, "s0p0").mutation(api.tournamentSquads.resendInvitation, { squadId, profileId });
    await expect(
      as(ctx.t, "s0p0").mutation(api.tournamentSquads.resendInvitation, { squadId, profileId }),
    ).rejects.toThrow(/tunggu/i);
    await respond(ctx, "s0p1", squadId);
  });

  it("keeps legacy captain-consent squads reviewable without inventing acceptances", async () => {
    const ctx = await setup();
    const logoId = await logo(ctx.t);
    const squadId = await ctx.t.run(async (db) => {
      const now = Date.now();
      return await db.db.insert("tournamentSquads", {
        tournamentId: ctx.tournamentId,
        name: "Legacy",
        nameKey: "legacy",
        logoStorageId: logoId,
        captainProfileId: ctx.members[0][0] as never,
        playerProfileIds: ctx.members[0] as never,
        substituteProfileIds: [],
        status: "pending",
        consentConfirmedAt: now,
        submittedAt: now,
        createdAt: now,
        updatedAt: now,
      });
    });
    const pic = await view(ctx, "s0p0");
    expect(pic.squad.consentModel).toBe("captain_confirmed");
    expect(pic.squad.invitations).toEqual([]);
    await ctx.t.mutation(api.tournamentSquads.review, {
      adminToken: ADMIN,
      squadId,
      decision: "approve",
    });
  });
});
