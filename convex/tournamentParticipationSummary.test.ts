import { anyApi } from "convex/server";
import { convexTest } from "convex-test";
import { describe, expect, it } from "vitest";
import schema from "./schema";
import { convexModules } from "./test.setup";

function createTest() {
  return convexTest(schema, convexModules);
}

async function seedTournament(
  t: ReturnType<typeof createTest>,
  options: {
    participantMode: "individual" | "team";
    status?: string;
    suffix?: string;
    registrationPolicy?: "solo_v2";
    registrationStartsAt?: string;
  },
) {
  return await t.run(async (ctx) => {
    const now = Date.now();
    const deadline = new Date(now + 60_000).toISOString();
    const roomId = await ctx.db.insert("rooms", {
      roomCode: `summary-${options.participantMode}${options.suffix ? `-${options.suffix}` : ""}`,
      title: "Tournament Summary Room",
      status: "Open",
      registrationState: "open",
      registrationDeadlineAt: deadline,
      ...(options.registrationStartsAt
        ? { registrationStartsAt: options.registrationStartsAt }
        : {}),
      registrationDeadline: "19.00",
      teamJoinEnabled: true,
      maxPlayers: 20,
      matchTime: "20.00",
      closedMessage: "Closed",
      createdAt: now,
      updatedAt: now,
    });
    await ctx.db.insert("tournaments", {
      roomId,
      name: "Community Cup",
      participantMode: options.participantMode,
      teamSize: options.participantMode === "team" ? 5 : 1,
      formatPreset: "single_elimination",
      status: options.status ?? "registration_open",
      ...(options.registrationPolicy ? { registrationPolicy: options.registrationPolicy } : {}),
      revision: 1,
      createdAt: now,
      updatedAt: now,
      createdBy: "test-admin",
      updatedBy: "test-admin",
    });
    return { roomId, deadline };
  });
}

describe("public room tournament summary", () => {
  it("explains team registration and when team generation happens without member data", async () => {
    const t = createTest();
    const { roomId, deadline } = await seedTournament(t, { participantMode: "team" });

    const summary = await t.query(anyApi.roomTournamentSummary.getForRoom, { roomId });

    expect(summary).toEqual({
      tournamentId: expect.any(String),
      tournamentName: "Community Cup",
      tournamentStatus: "registration_open",
      participantMode: "team",
      registrationStatus: "open",
      registrationDeadline: deadline,
      teamGenerationExpectation: "after_registration_closes",
    });
    expect(JSON.stringify(summary)).not.toMatch(/clerkUserId|profileId|phone|email|playerId/i);
  });

  it("explains individual mode without implying team generation", async () => {
    const t = createTest();
    const { roomId } = await seedTournament(t, { participantMode: "individual" });

    await expect(
      t.query(anyApi.roomTournamentSummary.getForRoom, { roomId }),
    ).resolves.toMatchObject({
      participantMode: "individual",
      teamGenerationExpectation: "not_required",
    });
  });

  it("exposes the V2 waitlist policy and fails closed before its start time", async () => {
    const t = createTest();
    const { roomId } = await seedTournament(t, {
      participantMode: "team",
      registrationPolicy: "solo_v2",
      registrationStartsAt: new Date(Date.now() + 60_000).toISOString(),
    });

    await expect(
      t.query(anyApi.roomTournamentSummary.getForRoom, { roomId }),
    ).resolves.toMatchObject({
      registrationPolicy: "solo_v2",
      registrationStatus: "closed",
    });
  });

  it.each(["registration_closed", "ready", "ongoing", "completed"] as const)(
    "keeps registration closed in the public summary when tournament status is %s",
    async (status) => {
      const t = createTest();
      const { roomId } = await seedTournament(t, {
        participantMode: "team",
        status,
        suffix: status,
      });

      await expect(
        t.query(anyApi.roomTournamentSummary.getForRoom, { roomId }),
      ).resolves.toMatchObject({ tournamentStatus: status, registrationStatus: "closed" });
    },
  );

  it("does not advertise open registration when the room itself is closed", async () => {
    const t = createTest();
    const { roomId } = await seedTournament(t, { participantMode: "team" });
    await t.run((ctx) => ctx.db.patch(roomId, { status: "Closed" }));

    await expect(
      t.query(anyApi.roomTournamentSummary.getForRoom, { roomId }),
    ).resolves.toMatchObject({
      tournamentStatus: "registration_open",
      registrationStatus: "closed",
    });
  });

  it("does not publish a draft or archived tournament summary", async () => {
    const t = createTest();
    const { roomId: draftRoomId } = await seedTournament(t, {
      participantMode: "team",
      status: "draft",
      suffix: "draft",
    });
    const { roomId: archivedRoomId } = await seedTournament(t, {
      participantMode: "team",
      status: "archived",
      suffix: "archived",
    });

    await expect(
      t.query(anyApi.roomTournamentSummary.getForRoom, { roomId: draftRoomId }),
    ).resolves.toBeNull();
    await expect(
      t.query(anyApi.roomTournamentSummary.getForRoom, { roomId: archivedRoomId }),
    ).resolves.toBeNull();
  });
});
