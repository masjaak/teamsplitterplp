import { writeFileSync } from "node:fs";
import type { Page } from "@playwright/test";
import { anyApi } from "convex/server";
import { clerk } from "@clerk/testing/playwright";
import { test, expect } from "./fixtures";
import { createBackendE2EClient } from "./dev-convex-client";
import { isTournamentDetailPath } from "./tournament-v2-paths";
import { formatEpochSchedule } from "../../src/lib/match-schedule";

const EVENT_PREFIX = "PLP V2 E2E";

type BrowserClerkWindow = Window & {
  Clerk?: {
    user?: { id?: string };
    session?: {
      id?: string;
      getToken: (options?: { template?: string }) => Promise<string | null>;
    };
  };
};

type TestEvent = {
  tournamentId: string;
  roomId: string;
  roomCode: string;
  name: string;
  playerIds: string[];
  clerkUserIds: string[];
  creationAttempted: boolean;
};

function requiredEnvironment(name: string) {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`BLOCKED: missing E2E variable ${name}`);
  return value;
}

function profileInput(input: {
  displayName: string;
  nickname: string;
  whatsappName: string;
  mlbbId: string;
  mainRole: string;
  secondaryRole: string;
  rank: string;
  stars: number;
}) {
  return {
    displayName: input.displayName,
    whatsappName: input.whatsappName,
    ingameNickname: input.nickname,
    mobileLegendId: input.mlbbId,
    mlbbId: input.mlbbId,
    mlbbServer: "8310",
    mlbbServerId: "8310",
    mainRole: input.mainRole,
    secondaryRole: input.secondaryRole,
    currentRank: input.rank,
    currentRankStars: input.stars,
    province: "Jawa Barat",
    cityOrRegency: "Kota Bandung",
    alreadyJoinedCommunityGroup: "no",
    reasonToJoin: "Temporary Tournament V2 development E2E profile.",
    cultureConsent: true,
    notificationConsent: true,
    registrationMode: "solo",
    allowNotifications: false,
    maritalStatus: "married",
    eligibilityAttested: true,
    hasChildren: false,
  };
}

function wibInput(timestamp: number) {
  return new Date(timestamp + 7 * 60 * 60 * 1000).toISOString().slice(0, 16);
}

function wibParts(timestamp: number) {
  const local = new Date(timestamp + 7 * 60 * 60 * 1000).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

function fixtureLedger() {
  const path = process.env.PLP_E2E_FIXTURE_LEDGER;
  if (!path) throw new Error("BLOCKED: E2E fixture ledger path is missing");
  return {
    path,
    state: { target: "formal-peccary-255", events: [] as TestEvent[], cleanupVerified: false },
  };
}

function persistFixtureLedger(ledger: ReturnType<typeof fixtureLedger>) {
  writeFileSync(ledger.path, `${JSON.stringify(ledger.state, null, 2)}\n`, { mode: 0o600 });
}

async function signInMember(page: Page, email: string, expectedUserId: string) {
  await page.goto("/sign-in");
  await clerk.signIn({
    page,
    signInParams: { strategy: "email_code", identifier: email },
  });

  console.log("BACKEND_E2E_STEP member_signin_submitted");
  await page.waitForFunction(
    () =>
      Boolean(
        (window as BrowserClerkWindow).Clerk?.user?.id &&
        (window as BrowserClerkWindow).Clerk?.session?.id,
      ),
    undefined,
    { timeout: 30_000 },
  );
  console.log("BACKEND_E2E_STEP member_authenticated");
  const userId = await page.evaluate(() => (window as BrowserClerkWindow).Clerk?.user?.id ?? null);
  if (userId !== expectedUserId)
    throw new Error("Clerk development user ID did not match the created test identity.");
  const token = await page.evaluate(async () => {
    const session = (window as BrowserClerkWindow).Clerk?.session;
    return session ? await session.getToken({ template: "convex" }) : null;
  });
  if (!token) throw new Error("Clerk development session did not return a Convex token.");
  return { userId, token };
}

async function signOutMember(page: Page) {
  await clerk.signOut({ page });
  await page.waitForFunction(() => !(window as BrowserClerkWindow).Clerk?.session?.id, undefined, {
    timeout: 15_000,
  });
}

function safeRuntimeMessage(message: string) {
  let sanitized = message
    .replace(/__clerk_testing_token=[^&\s]*/gi, "__clerk_testing_token=[redacted]")
    .replace(/sk_(?:test|live)_[a-z0-9_-]+/gi, "[redacted-clerk-secret]")
    .replace(
      /\beyJ[a-zA-Z0-9_-]{30,}\.[a-zA-Z0-9_-]{20,}\.[a-zA-Z0-9_-]{20,}\b/g,
      "[redacted-jwt]",
    );
  for (const name of [
    "CLERK_TESTING_TOKEN",
    "PLP_E2E_SUPERADMIN_PASSWORD",
    "PLP_E2E_BRACKET_OPERATOR_PASSWORD",
  ]) {
    const secret = process.env[name];
    if (secret) sanitized = sanitized.split(secret).join("[redacted-credential]");
  }
  return sanitized;
}

async function createApiEvent(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  adminToken: string,
  name: string,
  roomCode: string,
  formatPreset:
    | "round_robin"
    | "round_robin_to_single"
    | "round_robin_to_double"
    | "single_elimination"
    | "double_elimination",
  capacity: number,
  bestOf = 1,
  trackEvent: (event: TestEvent) => void,
) {
  const event: TestEvent = {
    tournamentId: "",
    roomId: "",
    roomCode,
    name,
    playerIds: [],
    clerkUserIds: [],
    creationAttempted: true,
  };
  trackEvent(event);
  const now = Date.now();
  const result = await client.mutation(anyApi.tournaments.createEvent, {
    adminToken,
    idempotencyKey: `tournament-v2-e2e-${roomCode}`,
    name,
    competitionType: "5v5",
    capacity,
    formatPreset,
    registrationStartsAt: new Date(now - 60 * 60_000).toISOString(),
    registrationDeadlineAt: new Date(now + 30 * 86_400_000).toISOString(),
    matchAt: new Date(now + 40 * 86_400_000).toISOString(),
    timezoneLabel: "WIB",
    openRegistration: true,
    bestOf,
    finalBestOf: 3,
    matchTime: "20:00 WIB",
    registrationDeadline: "Besok",
    closedMessage: "Development E2E fixture.",
    customRoomCode: roomCode,
  });
  event.tournamentId = String(result.tournamentId);
  event.roomId = String(result.roomId);
  event.roomCode = result.roomCode;
  trackEvent(event);
  return event;
}

async function getAdminData(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  adminToken: string,
  tournamentId: string,
) {
  return client.query(anyApi.tournaments.getAdmin, { adminToken, tournamentId });
}

async function prepareRoster(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  adminToken: string,
  tournamentId: string,
) {
  await client.mutation(anyApi.tournaments.transition, {
    adminToken,
    tournamentId,
    event: "close_registration",
  });
  const preview = await client.query(anyApi.tournaments.previewTeamGeneration, {
    adminToken,
    tournamentId,
  });
  const repeatedPreview = await client.query(anyApi.tournaments.previewTeamGeneration, {
    adminToken,
    tournamentId,
  });
  expect(repeatedPreview.fingerprint).toBe(preview.fingerprint);
  expect(preview.teamCount).toBeGreaterThan(0);
  expect(preview.assignedPlayerCount).toBe(preview.teamCount * 5);
  expect(
    preview.teams.every(
      (team: { players: Array<{ playerId: string }>; roleCoverage: string[] }) =>
        team.players.length === 5 &&
        new Set(team.players.map((player) => player.playerId)).size === 5 &&
        team.roleCoverage.length === 5 &&
        new Set(team.roleCoverage).size === 5,
    ),
  ).toBe(true);

  const generated = await client.mutation(anyApi.tournaments.generateTeams, {
    adminToken,
    tournamentId,
    expectedRevision: preview.expectedRevision,
    previewFingerprint: preview.fingerprint,
  });
  const locked = await client.mutation(anyApi.tournaments.lockRoster, {
    adminToken,
    tournamentId,
    expectedRevision: generated.revision,
  });
  return { preview, generated, locked };
}

async function applyPublishStartStage(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  adminToken: string,
  tournamentId: string,
  stageId: string,
) {
  let data = await getAdminData(client, adminToken, tournamentId);
  const preview = await client.query(anyApi.tournaments.previewStage, {
    adminToken,
    tournamentId,
    stageId,
    expectedRevision: data.tournament.revision,
  });
  await client.mutation(anyApi.tournaments.applyStage, {
    adminToken,
    tournamentId,
    stageId,
    expectedRevision: data.tournament.revision,
    previewToken: preview.previewToken,
  });
  data = await getAdminData(client, adminToken, tournamentId);
  if (data.tournament.status === "registration_closed") {
    await client.mutation(anyApi.tournaments.transition, {
      adminToken,
      tournamentId,
      event: "mark_ready",
    });
    data = await getAdminData(client, adminToken, tournamentId);
  }
  expect(["ready", "ongoing"]).toContain(data.tournament.status);
  await client.mutation(anyApi.tournaments.publishStage, {
    adminToken,
    tournamentId,
    stageId,
    expectedRevision: data.tournament.revision,
  });
  await client.mutation(anyApi.tournaments.transition, {
    adminToken,
    tournamentId,
    event: "start",
    confirmEarlyStart: true,
  });
  return preview;
}

async function createMemberProfile(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  input: ReturnType<typeof profileInput>,
  clerkUserId: string,
  token: string,
) {
  client.setAuth(token);
  const result = await client.mutation(anyApi.profiles.submitOnboarding, {
    clerkUserId,
    ...input,
  });
  let profile;
  try {
    profile = await client.query(anyApi.profiles.getMyProfile, { clerkUserId });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    if (!/operation was aborted due to timeout/i.test(message)) throw error;
    console.log("BACKEND_E2E_PROFILE_READBACK_RETRY bounded_client_timeout");
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    profile = await client.query(anyApi.profiles.getMyProfile, { clerkUserId });
  }
  expect(profile).toMatchObject({
    _id: result.profileId,
    clerkUserId,
    memberStatus: "pending_review",
  });
  console.log("BACKEND_E2E_STEP member_profile_persisted");
  client.clearAuth();
  return String(result.profileId);
}

async function simulateStage(
  client: ReturnType<typeof createBackendE2EClient>["client"],
  adminToken: string,
  tournamentId: string,
  stageId: string,
  options: {
    grandFinalOne?: "upper" | "lower";
    resetWinner?: "upper" | "lower";
    roundRobinHigherSeedWins?: boolean;
  } = {},
) {
  for (let step = 0; step < 100; step++) {
    const state = await getAdminData(client, adminToken, tournamentId);
    const matches = state.matches
      .filter((match: { stageId: string }) => match.stageId === stageId)
      .sort(
        (a: { round: number; matchNumber: number }, b: { round: number; matchNumber: number }) =>
          a.round - b.round || a.matchNumber - b.matchNumber,
      );
    const match = matches.find(
      (candidate: {
        status: string;
        participantAId?: string;
        participantBId?: string;
        resultRevision?: number;
      }) =>
        candidate.status === "scheduled" && candidate.participantAId && candidate.participantBId,
    );
    if (!match) {
      if (
        matches.every((candidate: { status: string }) =>
          ["finished", "bye", "not_required"].includes(candidate.status),
        )
      ) {
        return { state, matches };
      }
      throw new Error("Bracket simulation stalled before the stage settled.");
    }

    let winnerIsA = true;
    if (
      match.bracketSection === "grand_final" &&
      match.round === 1 &&
      options.grandFinalOne === "lower"
    ) {
      winnerIsA = false;
    }
    if (match.matchKey === "de-gf-reset" && options.resetWinner === "lower") winnerIsA = false;
    if (options.roundRobinHigherSeedWins) {
      const seedByParticipant = new Map(
        state.participants.map((participant: { _id: string; seed: number }) => [
          String(participant._id),
          participant.seed,
        ]),
      );
      const seedA = seedByParticipant.get(String(match.participantAId));
      const seedB = seedByParticipant.get(String(match.participantBId));
      if (seedA === undefined || seedB === undefined || seedA === seedB) {
        throw new Error("Round Robin fixture is missing distinct participant seeds.");
      }
      winnerIsA = seedA < seedB;
    }
    const winsNeeded = Math.ceil((match.bestOf ?? 1) / 2);
    await client.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken,
      matchId: match._id,
      scoreA: winnerIsA ? winsNeeded : 0,
      scoreB: winnerIsA ? 0 : winsNeeded,
      confirmEarlyStart: true,
      expectedResultRevision: match.resultRevision ?? 0,
    });
  }
  throw new Error("Bracket simulation exceeded its bounded match count.");
}

test("Tournament V2 authenticated backend workflow, authorization, brackets, schedule, and cleanup", async ({
  page,
}) => {
  test.setTimeout(600_000);
  const clientWrapper = createBackendE2EClient();
  const client = clientWrapper.client;
  const memberAEmail = requiredEnvironment("PLP_E2E_MEMBER_A_EMAIL");
  const memberAId = requiredEnvironment("PLP_E2E_MEMBER_A_CLERK_USER_ID");
  const memberBEmail = requiredEnvironment("PLP_E2E_MEMBER_B_EMAIL");
  const memberBId = requiredEnvironment("PLP_E2E_MEMBER_B_CLERK_USER_ID");
  const superadminUsername = requiredEnvironment("PLP_E2E_SUPERADMIN_USERNAME");
  const superadminPassword = requiredEnvironment("PLP_E2E_SUPERADMIN_PASSWORD");
  const operatorUsername = requiredEnvironment("PLP_E2E_BRACKET_OPERATOR_USERNAME");
  const operatorPassword = requiredEnvironment("PLP_E2E_BRACKET_OPERATOR_PASSWORD");
  const runId = Date.now().toString(36).toUpperCase();
  const mainName = `${EVENT_PREFIX} ${runId} 32-team capacity event`;
  const mainRoomCode = `T2E2E${runId}MAIN`;
  const ledger = fixtureLedger();
  const events: TestEvent[] = [];
  const pageErrors: string[] = [];
  let memberPage: Page | undefined;
  let adminToken = "";
  let operatorToken = "";
  let operatorAdminId = "";
  let operatorAccessId = "";
  let profileAId = "";
  let profileBId = "";
  let memberAToken = "";
  let memberBToken = "";
  let fixtureCleanupVerified = false;
  let cleanupError: string | undefined;
  const observePageErrors = (observedPage: Page) => {
    if (observedPage === page) {
      observedPage.on("framenavigated", (frame) => {
        if (frame === observedPage.mainFrame()) {
          const pathname = new URL(frame.url()).pathname.replace(
            /\/admin\/tournaments\/[^/]+/,
            "/admin/tournaments/:id",
          );
          console.log(`BACKEND_E2E_NAV ${pathname}`);
        }
      });
    }
    observedPage.on("pageerror", (error) => pageErrors.push(safeRuntimeMessage(error.message)));
    observedPage.on("console", (message) => {
      if (message.type() === "error") pageErrors.push(safeRuntimeMessage(message.text()));
    });
  };
  observePageErrors(page);

  const persist = () => {
    ledger.state.events = events;
    Object.assign(ledger.state, {
      superadminId: process.env.PLP_E2E_SUPERADMIN_ID ?? null,
      operatorAdminId: operatorAdminId || null,
      memberUserIds: [memberAId, memberBId],
      profileIds: [profileAId, profileBId].filter(Boolean),
      cleanupVerified: fixtureCleanupVerified,
      cleanupError,
    });
    persistFixtureLedger(ledger);
  };
  const trackEvent = (event: TestEvent) => {
    if (!events.includes(event)) events.push(event);
    persist();
  };

  try {
    const superadminSession = await client.action(anyApi.auth.loginAdmin, {
      username: superadminUsername,
      password: superadminPassword,
    });
    adminToken = superadminSession.token;

    await page.goto("/admin/tournaments/new");
    await page.getByPlaceholder("Username").fill(superadminUsername);
    await page.getByPlaceholder("Password").fill(superadminPassword);
    await page.getByRole("button", { name: "Masuk Dashboard" }).click();
    await expect(page.getByPlaceholder("Contoh: PLP Community Cup")).toBeVisible({
      timeout: 30_000,
    });
    console.log("BACKEND_E2E_STEP superadmin_ui_login_pass");

    const operatorInvite = await client.action(anyApi.auth.createAdminInvite, {
      adminToken,
      permissions: ["bracket_match"],
      expiresInDays: 1,
    });
    await client.action(anyApi.auth.registerAdminWithInvite, {
      inviteCode: operatorInvite.code,
      username: operatorUsername,
      label: "PLP V2 E2E bracket operator",
      password: operatorPassword,
    });
    const accessList = await client.query(anyApi.auth.listAdminAccess, { adminToken });
    const operatorAccess = accessList.find(
      (row: { username: string }) => row.username === operatorUsername,
    );
    expect(operatorAccess).toMatchObject({
      role: "admin",
      status: "active",
      permissions: ["bracket_match"],
    });
    operatorAdminId = operatorAccess.adminId;
    operatorAccessId = operatorAccess.accessId;
    const operatorSession = await client.action(anyApi.auth.loginAdmin, {
      username: operatorUsername,
      password: operatorPassword,
    });
    operatorToken = operatorSession.token;
    persist();
    console.log("BACKEND_E2E_STEP bracket_operator_created");

    await page.getByPlaceholder("Contoh: PLP Community Cup").fill(mainName);
    const formatSelect = page.getByRole("combobox").first();
    await formatSelect.click();
    await page.getByRole("option", { name: "Double Elimination", exact: true }).click();
    await page.getByRole("button", { name: /Lanjut/ }).click();
    await page.locator('input[type="number"]').fill("32");
    await page.getByRole("button", { name: /Lanjut/ }).click();
    const now = Date.now();
    const dateInputs = page.locator('input[type="datetime-local"]');
    await dateInputs.nth(0).fill(wibInput(now - 60 * 60_000));
    await dateInputs.nth(1).fill(wibInput(now + 30 * 86_400_000));
    await dateInputs.nth(2).fill(wibInput(now + 40 * 86_400_000));
    await page.locator('input[type="checkbox"]').check();
    await page.locator('input[maxlength="40"]').fill(mainRoomCode);
    await page.getByRole("button", { name: /Lanjut/ }).click();
    await expect(page.getByText("Kuota utama", { exact: false })).toBeVisible();
    const mainEvent: TestEvent = {
      tournamentId: "",
      roomId: "",
      roomCode: mainRoomCode,
      name: mainName,
      playerIds: [],
      clerkUserIds: [memberAId, memberBId],
      creationAttempted: false,
    };
    trackEvent(mainEvent);
    mainEvent.creationAttempted = true;
    persist();
    const createdEventNavigation = page.waitForURL((url) => isTournamentDetailPath(url.pathname), {
      timeout: 30_000,
    });
    console.log("BACKEND_E2E_STEP main_event_submit_started");
    const createEventClick = page
      .getByRole("button", { name: "Buat event" })
      .click({ noWaitAfter: true })
      .then(() => "clicked" as const);
    const navigationResult = await Promise.race([
      createEventClick,
      createdEventNavigation.then(() => "navigated" as const),
    ]);
    if (navigationResult === "clicked") await createdEventNavigation;
    const mainTournamentId = decodeURIComponent(
      new URL(page.url()).pathname.split("/").pop() ?? "",
    );
    mainEvent.tournamentId = mainTournamentId;
    persist();
    console.log("BACKEND_E2E_STEP main_event_created");
    const mainData = await getAdminData(client, adminToken, mainTournamentId);
    console.log("BACKEND_E2E_STEP main_event_readback");
    mainEvent.roomId = String(mainData.room._id);
    mainEvent.roomCode = mainData.room.roomCode;
    persist();
    const canonicalRoom = await client.query(anyApi.rooms.getRoomByCode, {
      roomCode: mainData.room.roomCode,
    });
    expect(canonicalRoom?._id).toBe(mainData.room._id);
    await expect(
      client.query(anyApi.roomTournamentSummary.getForRoom, { roomId: mainData.room._id }),
    ).resolves.toMatchObject({
      tournamentName: mainName,
      registrationPolicy: "solo_v2",
      registrationStatus: "open",
    });
    console.log("BACKEND_E2E_STEP room_tournament_relationship_verified");
    expect(mainData.room.maxPlayers).toBe(160);
    expect(mainData.tournament.registrationPolicy).toBe("solo_v2");
    expect(mainData.tournament.status).toBe("registration_open");
    await page.getByRole("link", { name: "Peserta & waiting list" }).click();
    await expect(page.getByText("0 / 160 eligible players", { exact: true })).toBeVisible({
      timeout: 20_000,
    });
    console.log("BACKEND_E2E_STEP participant_tab_ready");

    memberPage = await page.context().newPage();
    observePageErrors(memberPage);
    const memberAAuth = await signInMember(memberPage, memberAEmail, memberAId);
    console.log("BACKEND_E2E_STEP member_a_authenticated");
    memberAToken = memberAAuth.token;
    const profileAInput = profileInput({
      displayName: "PLP V2 E2E Member A",
      nickname: `T2E2E${runId}A`,
      whatsappName: "628000000001",
      mlbbId: "123456789012",
      mainRole: "Jungle",
      secondaryRole: "Roam",
      rank: "Mythical Glory",
      stars: 50,
    });
    profileAId = await createMemberProfile(client, profileAInput, memberAId, memberAToken);
    console.log("BACKEND_E2E_STEP member_a_profile_persisted");
    client.setAuth(memberAToken);
    await expect(
      client.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: memberAId,
        roomId: mainEvent.roomId,
      }),
    ).rejects.toThrow("Akses member belum tersedia.");
    client.clearAuth();
    const memberAFixture = await client.mutation(anyApi.devE2EFixtures.grantTestMembershipFixture, {
      adminToken,
      profileId: profileAId,
      expectedClerkUserId: memberAId,
    });
    expect(memberAFixture).toMatchObject({
      externalMembershipVerified: false,
      memberStatus: "verified_member",
    });
    await memberPage.goto(`/room/${mainEvent.roomCode}`);
    await expect(memberPage.getByRole("button", { name: "Daftar solo" })).toBeVisible();
    await memberPage.getByRole("button", { name: "Daftar solo" }).click();
    await expect(memberPage.getByText("Kamu sudah terdaftar")).toBeVisible();
    await expect(page.getByText("1 / 160 eligible players", { exact: true })).toBeVisible();
    const afterMemberA = await getAdminData(client, adminToken, mainTournamentId);
    const memberAPlayer = afterMemberA.playerCandidates.find(
      (player: { nickname: string }) =>
        player.nickname === profileAInput.ingameNickname.toLowerCase(),
    );
    expect(memberAPlayer).toBeTruthy();
    mainEvent.playerIds.push(memberAPlayer._id);
    persist();

    const seededMain = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: mainTournamentId,
    });
    mainEvent.playerIds.push(...seededMain.playerIds);
    persist();
    expect(seededMain.count).toBe(159);
    const fullMain = await getAdminData(client, adminToken, mainTournamentId);
    expect(
      fullMain.playerCandidates.filter(
        (player: { tournamentRegistrationState?: string }) =>
          player.tournamentRegistrationState === "main",
      ),
    ).toHaveLength(160);
    await expect(page.getByText("160 / 160 eligible players", { exact: true })).toBeVisible();

    await signOutMember(memberPage);
    const memberBAuth = await signInMember(memberPage, memberBEmail, memberBId);
    memberBToken = memberBAuth.token;
    const profileBInput = profileInput({
      displayName: "PLP V2 E2E Member B",
      nickname: `T2E2E${runId}B`,
      whatsappName: "628000000002",
      mlbbId: "123456789013",
      mainRole: "EXP",
      secondaryRole: "Mid",
      rank: "Mythic",
      stars: 12,
    });
    profileBId = await createMemberProfile(client, profileBInput, memberBId, memberBToken);
    const memberBFixture = await client.mutation(anyApi.devE2EFixtures.grantTestMembershipFixture, {
      adminToken,
      profileId: profileBId,
      expectedClerkUserId: memberBId,
    });
    expect(memberBFixture.externalMembershipVerified).toBe(false);
    await memberPage.goto(`/room/${mainEvent.roomCode}`);
    await expect(memberPage.getByRole("button", { name: "Daftar solo" })).toBeVisible();
    await memberPage.getByRole("button", { name: "Daftar solo" }).click();
    await expect(memberPage.getByText("Kamu masuk waiting list")).toBeVisible();
    await expect(page.getByText("1 waiting-list applicant", { exact: true })).toBeVisible();
    const afterMemberB = await getAdminData(client, adminToken, mainTournamentId);
    const memberBWaitlist = afterMemberB.waitlistCandidates.find(
      (player: { nickname: string }) =>
        player.nickname === profileBInput.ingameNickname.toLowerCase(),
    );
    expect(memberBWaitlist).toBeTruthy();
    mainEvent.playerIds.push(memberBWaitlist._id);
    persist();
    client.setAuth(memberBToken);
    await client.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
      clerkUserId: memberBId,
      roomId: mainEvent.roomId,
    });
    client.clearAuth();
    const afterDuplicateB = await getAdminData(client, adminToken, mainTournamentId);
    expect(
      afterDuplicateB.waitlistCandidates.filter(
        (player: { nickname: string }) =>
          player.nickname === profileBInput.ingameNickname.toLowerCase(),
      ),
    ).toHaveLength(1);

    client.setAuth(memberAToken);
    await client.mutation(anyApi.tournamentParticipation.leaveTournament, {
      clerkUserId: memberAId,
      roomId: mainEvent.roomId,
    });
    const cancelledA = await client.query(
      anyApi.tournamentParticipation.getMyTournamentParticipation,
      {
        clerkUserId: memberAId,
        roomId: mainEvent.roomId,
      },
    );
    expect(cancelledA.status).toBe("cancelled");
    client.clearAuth();
    const vacancy = await getAdminData(client, adminToken, mainTournamentId);
    expect(
      vacancy.playerCandidates.filter(
        (player: { tournamentRegistrationState?: string }) =>
          player.tournamentRegistrationState === "main",
      ),
    ).toHaveLength(159);
    expect(vacancy.waitlistCandidates).toHaveLength(1);
    await expect(page.getByText("159 / 160 eligible players", { exact: true })).toBeVisible();

    await page.getByRole("button", { name: "Promosikan antrean terdepan", exact: true }).click();
    await expect(page.getByText("160 / 160 eligible players", { exact: true })).toBeVisible({
      timeout: 30_000,
    });
    await expect(memberPage.getByText("Kamu sudah terdaftar")).toBeVisible({ timeout: 30_000 });
    let promoted = await getAdminData(client, adminToken, mainTournamentId);
    for (let retry = 0; retry < 8; retry++) {
      const mainCount = promoted.playerCandidates.filter(
        (player: { tournamentRegistrationState?: string }) =>
          player.tournamentRegistrationState === "main",
      ).length;
      if (mainCount === 160 && promoted.waitlistCandidates.length === 0) break;
      await new Promise((resolve) => setTimeout(resolve, 250));
      promoted = await getAdminData(client, adminToken, mainTournamentId);
    }
    expect(
      promoted.playerCandidates.filter(
        (player: { tournamentRegistrationState?: string }) =>
          player.tournamentRegistrationState === "main",
      ),
    ).toHaveLength(160);
    expect(promoted.waitlistCandidates).toHaveLength(0);

    await page.getByRole("button", { name: "Tutup Registration", exact: true }).click();
    await expect(
      page.getByRole("button", { name: "Buka Registration", exact: true }),
    ).toBeVisible();
    const registrationClosed = await getAdminData(client, adminToken, mainTournamentId);
    expect(registrationClosed.tournament.status).toBe("registration_closed");

    const rosterPreview = await client.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken,
      tournamentId: mainTournamentId,
    });
    const repeatedMainRosterPreview = await client.query(anyApi.tournaments.previewTeamGeneration, {
      adminToken,
      tournamentId: mainTournamentId,
    });
    expect(repeatedMainRosterPreview.fingerprint).toBe(rosterPreview.fingerprint);
    await page.getByRole("button", { name: "Preview pembagian team", exact: true }).click();
    const generationPreviewRegion = page.getByRole("region", { name: "Preview pembagian team" });
    await expect(generationPreviewRegion).toBeVisible();
    const firstPreviewTeam = generationPreviewRegion.locator("details").first();
    await firstPreviewTeam.locator("summary").click();
    await expect(firstPreviewTeam.getByText(/★/).first()).toBeVisible();
    await expect(
      firstPreviewTeam.getByText(/Roamer|Jungler|Midlaner|Goldlaner|Explaner/).first(),
    ).toBeVisible();
    await generationPreviewRegion.getByRole("button", { name: "Setujui pembagian" }).click();
    await page.getByRole("button", { name: "Setujui & kunci roster", exact: true }).click();
    await expect(page.getByText("Roster tournament dikunci.")).toBeVisible();
    const mainRosterReadback = await getAdminData(client, adminToken, mainTournamentId);
    expect(mainRosterReadback.teamCandidates).toHaveLength(32);
    expect(mainRosterReadback.tournament.rosterStatus).toBe("locked");
    const roster = { preview: rosterPreview };
    console.log("BACKEND_E2E_STEP main_roster_locked");
    expect(roster.preview.teamCount).toBe(32);
    expect(roster.preview.assignedPlayerCount).toBe(160);
    const generatedPlayers = roster.preview.teams.flatMap(
      (team: {
        players: Array<{
          playerId: string;
          rank: string;
          rankStars: number;
          mainRole: string;
          secondaryRoleSnapshot?: string | null;
          assignedCompetitiveRole: string;
          fallbackUsed?: boolean;
        }>;
      }) => team.players,
    );
    expect(
      new Set(generatedPlayers.map((player: { playerId: string }) => player.playerId)).size,
    ).toBe(160);
    expect(
      generatedPlayers.every((player: { rankStars: number }) => Number.isFinite(player.rankStars)),
    ).toBe(true);
    expect(
      generatedPlayers.every(
        (player: {
          mainRole: string;
          secondaryRoleSnapshot?: string | null;
          assignedCompetitiveRole: string;
          fallbackUsed?: boolean;
        }) =>
          player.fallbackUsed
            ? player.assignedCompetitiveRole === player.secondaryRoleSnapshot
            : player.assignedCompetitiveRole === player.mainRole,
      ),
    ).toBe(true);
    const rankDistribution = Object.fromEntries(
      [...new Set(generatedPlayers.map((player: { rank: string }) => player.rank))]
        .sort()
        .map((rank) => [
          rank,
          generatedPlayers.filter((player: { rank: string }) => player.rank === rank).length,
        ]),
    );
    const rankStarsDistribution = Object.fromEntries(
      [...new Set(generatedPlayers.map((player: { rank: string }) => player.rank))]
        .sort()
        .map((rank) => {
          const stars = generatedPlayers
            .filter((player: { rank: string }) => player.rank === rank)
            .map((player: { rankStars: number }) => player.rankStars);
          return [rank, { count: stars.length, min: Math.min(...stars), max: Math.max(...stars) }];
        }),
    );
    const fallbackCount = generatedPlayers.filter(
      (player: { fallbackUsed?: boolean }) => player.fallbackUsed,
    ).length;
    expect(fallbackCount).toBeGreaterThan(0);
    const teamBalanceMetrics = roster.preview.teams.map(
      (team: {
        teamIndex: number;
        totalScore: number;
        roleCoverage: string[];
        players: Array<{ rank: string; rankStars: number }>;
      }) => ({
        team: team.teamIndex,
        rankScore: team.totalScore,
        rankStars: team.players.reduce((sum, player) => sum + player.rankStars, 0),
        coreRoleCoverage: team.roleCoverage,
        highRankCount: team.players.filter((player) =>
          ["Mythical Immortal", "Mythical Glory", "Mythical Honor"].includes(player.rank),
        ).length,
      }),
    );
    console.log(
      `T2E2E_BALANCE_METRICS ${JSON.stringify({ teams: 32, players: 160, rankDistribution, rankStarsDistribution, scoreGap: roster.preview.scoreGap, primaryRoleAssignments: generatedPlayers.length - fallbackCount, secondaryRoleFallbacks: fallbackCount, teamBalanceMetrics })}`,
    );

    const mainDataAfterLock = await getAdminData(client, adminToken, mainTournamentId);
    expect(mainDataAfterLock.teamCandidates).toHaveLength(32);
    const publicMain = await client.query(anyApi.tournaments.getPublic, {
      tournamentId: mainTournamentId,
    });
    expect(publicMain?.participants).toHaveLength(32);
    const publicRosterIds = publicMain.participants.flatMap(
      (team: { roster: Array<{ playerId: string }> }) =>
        team.roster.map((player) => player.playerId),
    );
    expect(publicRosterIds).toHaveLength(160);
    expect(new Set(publicRosterIds).size).toBe(160);

    client.setAuth(memberBToken);
    const memberBParticipation = await client.query(
      anyApi.tournamentParticipation.getMyTournamentParticipation,
      {
        clerkUserId: memberBId,
        roomId: mainEvent.roomId,
      },
    );
    expect(memberBParticipation).toMatchObject({ status: "assigned" });
    expect(memberBParticipation.team.rosterCount).toBe(5);
    expect(memberBParticipation.team.catalogIdentity.logoSrc).toMatch(/^\/team-logos\//);
    const assignedTeamName = memberBParticipation.team.teamName;
    client.clearAuth();

    const stageId = String(mainDataAfterLock.stages[0]._id);
    const firstStagePreview = await applyPublishStartStage(
      client,
      adminToken,
      mainTournamentId,
      stageId,
    );
    expect(firstStagePreview.matches.length).toBeGreaterThan(0);
    let mainAfterStage = await getAdminData(client, adminToken, mainTournamentId);
    expect(mainAfterStage.tournament.status).toBe("ongoing");
    await expect(
      client.mutation(anyApi.tournaments.transition, {
        adminToken,
        tournamentId: mainTournamentId,
        event: "open_registration",
      }),
    ).rejects.toThrow();
    const mainMatches = mainAfterStage.matches.filter(
      (match: { stageId: string }) => match.stageId === stageId,
    );
    const sourceMatch = mainMatches.find(
      (match: { status: string; participantAId?: string; participantBId?: string }) =>
        match.status === "scheduled" && match.participantAId && match.participantBId,
    );
    expect(sourceMatch).toBeTruthy();

    const scheduleConfig = {
      startDate: new Date(Date.now() + 86_400_000).toISOString().slice(0, 10),
      timezone: "WIB" as const,
      dailyStart: "20:00",
      dailyEnd: "00:00",
      slotIntervalMinutes: 60,
      bo1Minutes: 60,
      bo3Minutes: 120,
      bo5Minutes: 180,
      parallelCapacity: 1,
      restBufferMinutes: 30,
      roundsOnSeparateDays: true,
    };
    mainAfterStage = await getAdminData(client, adminToken, mainTournamentId);
    const schedulePreview = await client.query(anyApi.tournaments.previewSchedule, {
      adminToken,
      tournamentId: mainTournamentId,
      stageId,
      expectedRevision: mainAfterStage.tournament.revision,
      config: scheduleConfig,
    });
    expect(schedulePreview.rows.length).toBe(mainMatches.length);
    expect(schedulePreview.conflicts).toEqual([]);
    const plannedRows = schedulePreview.rows
      .filter((row: { scheduledAt?: number }) => typeof row.scheduledAt === "number")
      .sort(
        (a: { scheduledAt: number }, b: { scheduledAt: number }) => a.scheduledAt - b.scheduledAt,
      );
    expect(plannedRows).toHaveLength(mainMatches.length);
    expect(wibParts(plannedRows[0].scheduledAt).time).toBe("20:00");
    expect(wibParts(plannedRows[1].scheduledAt).time).toBe("21:00");
    const sourcePlan = plannedRows.find(
      (row: { matchKey: string }) => row.matchKey === sourceMatch.matchKey,
    );
    const nextPlan = plannedRows.find(
      (row: { matchKey: string }) => row.matchKey === sourceMatch.nextMatchKey,
    );
    expect(sourcePlan).toBeTruthy();
    expect(nextPlan).toBeTruthy();
    expect(wibParts(nextPlan.scheduledAt).date).not.toBe(wibParts(sourcePlan.scheduledAt).date);

    await page.goto("/admin/bracket-match");
    const mainTournamentCard = page.getByRole("button").filter({ hasText: mainName }).first();
    await expect(mainTournamentCard).toBeVisible();
    await mainTournamentCard.click();
    await expect(page.getByRole("region", { name: "Jadwal pertandingan" })).toBeVisible();
    await page.getByText("Perencanaan otomatis", { exact: true }).click();
    await page.getByLabel("Tanggal mulai").fill(scheduleConfig.startDate);
    await page.getByLabel("Mulai harian").fill(scheduleConfig.dailyStart);
    await page.getByLabel("Selesai harian").fill(scheduleConfig.dailyEnd);
    await page.getByLabel("Match paralel").fill(String(scheduleConfig.parallelCapacity));
    await page.getByLabel("Rencanakan round berikutnya pada hari berbeda").check();
    await page.getByRole("button", { name: "Preview jadwal", exact: true }).click();
    await expect(
      page.getByText(`Preview · ${schedulePreview.changeCount} perubahan`),
    ).toBeVisible();
    await expect(
      page.getByText(formatEpochSchedule(plannedRows[0].scheduledAt, "WIB"), { exact: true }),
    ).toBeVisible();
    await expect(
      page.getByText(formatEpochSchedule(plannedRows[1].scheduledAt, "WIB"), { exact: true }),
    ).toBeVisible();
    await page.getByLabel(/Saya sudah memeriksa preview/).check();
    await page.getByRole("button", { name: "Terapkan jadwal", exact: true }).click();
    await expect(page.getByText("Jadwal stage disimpan.")).toBeVisible();

    mainAfterStage = await getAdminData(client, adminToken, mainTournamentId);
    const scheduled = mainAfterStage.matches.filter(
      (match: { stageId: string }) => match.stageId === stageId,
    );
    expect(
      scheduled.every((match: { scheduledAt?: number }) => typeof match.scheduledAt === "number"),
    ).toBe(true);
    const targetMatch = scheduled.find((match: { _id: string }) => match._id === sourceMatch._id)!;
    if (targetMatch.nextMatchKey) {
      const dependentMatch = scheduled.find(
        (match: { matchKey: string }) => match.matchKey === targetMatch.nextMatchKey,
      );
      if (dependentMatch) {
        const dependencyConflict = await client.query(anyApi.tournaments.previewMatchSchedule, {
          adminToken,
          tournamentId: mainTournamentId,
          matchId: dependentMatch._id,
          scheduledAt: targetMatch.scheduledAt,
          expectedScheduleRevision: dependentMatch.scheduleRevision ?? 0,
        });
        expect(dependencyConflict.conflicts.length).toBeGreaterThan(0);
      }
    }
    const targetScheduleRevision = targetMatch.scheduleRevision ?? 0;
    let overrideAt = targetMatch.scheduledAt + 60 * 60_000;
    const operatorScheduleRequest = {
      adminToken: operatorToken,
      tournamentId: mainTournamentId,
      matchId: targetMatch._id,
      scheduledAt: overrideAt,
      expectedScheduleRevision: targetScheduleRevision,
      reason: "Tournament V2 development E2E manual override",
    };
    let operatorPreview = await client.query(
      anyApi.tournaments.previewMatchSchedule,
      operatorScheduleRequest,
    );
    for (let offset = 2; operatorPreview.conflicts.length > 0 && offset <= 10; offset++) {
      overrideAt = targetMatch.scheduledAt + offset * 60 * 60_000;
      operatorScheduleRequest.scheduledAt = overrideAt;
      operatorPreview = await client.query(
        anyApi.tournaments.previewMatchSchedule,
        operatorScheduleRequest,
      );
    }
    expect(operatorPreview.conflicts).toEqual([]);
    await client.mutation(anyApi.tournaments.setTournamentMatchSchedule, operatorScheduleRequest);
    await expect(
      client.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        ...operatorScheduleRequest,
        scheduledAt: overrideAt + 10 * 60_000,
      }),
    ).rejects.toThrow(/Jadwal berubah|revision/i);
    const scheduleReadback = await getAdminData(client, adminToken, mainTournamentId);
    const persistedOverride = scheduleReadback.matches.find(
      (match: { _id: string }) => match._id === targetMatch._id,
    );
    expect(persistedOverride).toMatchObject({ scheduledAt: overrideAt, scheduleSource: "manual" });

    const operatorOverrideRevision =
      persistedOverride.scheduleRevision ?? targetScheduleRevision + 1;
    let uiOverrideAt = overrideAt + 60 * 60_000;
    let uiOverridePreview = await client.query(anyApi.tournaments.previewMatchSchedule, {
      adminToken,
      tournamentId: mainTournamentId,
      matchId: targetMatch._id,
      scheduledAt: uiOverrideAt,
      expectedScheduleRevision: operatorOverrideRevision,
    });
    for (let offset = 2; uiOverridePreview.conflicts.length > 0 && offset <= 48; offset++) {
      uiOverrideAt = overrideAt + offset * 60 * 60_000;
      uiOverridePreview = await client.query(anyApi.tournaments.previewMatchSchedule, {
        adminToken,
        tournamentId: mainTournamentId,
        matchId: targetMatch._id,
        scheduledAt: uiOverrideAt,
        expectedScheduleRevision: operatorOverrideRevision,
      });
    }
    expect(uiOverridePreview.conflicts).toEqual([]);

    await memberPage.goto(`/tournament/${mainTournamentId}`);
    await expect(memberPage.getByText(mainName, { exact: true })).toBeVisible();
    await page.getByText(/Edit waktu per match/).click();
    await page
      .getByLabel("Cari match untuk edit jadwal", { exact: true })
      .fill(targetMatch.matchKey);
    const uiMatchTimeInput = page.getByLabel(`Waktu ${targetMatch.matchKey}`, { exact: true });
    await expect(uiMatchTimeInput).toBeVisible();
    const uiManualScheduleCard = uiMatchTimeInput.locator("xpath=../..");
    await uiMatchTimeInput.fill(wibInput(uiOverrideAt));
    await page
      .getByLabel(`Alasan ${targetMatch.matchKey}`, { exact: true })
      .fill("Final acceptance browser schedule override.");
    await uiManualScheduleCard.getByRole("button", { name: "Preview waktu" }).click();
    await expect(uiManualScheduleCard.getByText(/Waktu baru:/)).toBeVisible();
    await expect(uiManualScheduleCard.getByRole("alert")).toHaveCount(0);
    await uiManualScheduleCard.getByRole("button", { name: "Simpan waktu" }).click();
    await expect(page.getByText(`Jadwal ${targetMatch.matchKey} disimpan.`)).toBeVisible();

    const uiScheduleReadback = await getAdminData(client, adminToken, mainTournamentId);
    const uiPersistedOverride = uiScheduleReadback.matches.find(
      (match: { _id: string }) => match._id === targetMatch._id,
    );
    expect(uiPersistedOverride).toMatchObject({
      scheduledAt: uiOverrideAt,
      scheduleSource: "manual",
    });
    operatorScheduleRequest.expectedScheduleRevision =
      uiPersistedOverride.scheduleRevision ?? operatorOverrideRevision + 1;
    overrideAt = uiOverrideAt;
    const memberScheduleLabel = formatEpochSchedule(uiOverrideAt, "WIB");
    await expect(memberPage.getByText(memberScheduleLabel, { exact: false })).toBeVisible({
      timeout: 30_000,
    });
    await memberPage.reload();
    await expect(memberPage.getByText(memberScheduleLabel, { exact: false })).toBeVisible();

    const successor = targetMatch.nextMatchKey
      ? uiScheduleReadback.matches.find(
          (match: { matchKey: string }) => match.matchKey === targetMatch.nextMatchKey,
        )
      : undefined;
    const successorScheduleBeforeResult = successor?.scheduledAt;
    await client.mutation(anyApi.tournaments.updateMatchResult, {
      adminToken,
      matchId: targetMatch._id,
      scoreA: 1,
      scoreB: 0,
      confirmEarlyStart: true,
      expectedResultRevision: targetMatch.resultRevision ?? 0,
    });
    const afterResult = await getAdminData(client, adminToken, mainTournamentId);
    const matchAfterResult = afterResult.matches.find(
      (match: { _id: string }) => match._id === targetMatch._id,
    );
    expect(matchAfterResult).toMatchObject({
      scheduledAt: overrideAt,
      scheduleSource: "manual",
      status: "finished",
    });
    if (successor && successorScheduleBeforeResult !== undefined) {
      expect(
        afterResult.matches.find((match: { _id: string }) => match._id === successor._id)
          ?.scheduledAt,
      ).toBe(successorScheduleBeforeResult);
    }
    await expect(
      client.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        ...operatorScheduleRequest,
        scheduledAt: overrideAt + 86_400_000,
      }),
    ).rejects.toThrow(/Match sudah selesai/);

    await expect(
      client.mutation(anyApi.tournaments.updateSettings, {
        adminToken: operatorToken,
        tournamentId: mainTournamentId,
        name: `${mainName} unauthorized change`,
        matchAt: new Date(Date.now() + 50 * 86_400_000).toISOString(),
        registrationDeadlineAt: new Date(Date.now() + 45 * 86_400_000).toISOString(),
        timezoneLabel: "WIB",
      }),
    ).rejects.toThrow();
    const expiredOperator = await client.mutation(anyApi.devE2EFixtures.expireTestAdminSessions, {
      adminToken,
      targetAdminId: operatorAdminId,
    });
    expect(expiredOperator.expiredSessions).toBeGreaterThan(0);
    await expect(
      client.mutation(anyApi.tournaments.updateSettings, {
        adminToken: operatorToken,
        tournamentId: mainTournamentId,
        name: `${mainName} expired session attempt`,
        matchAt: new Date(Date.now() + 50 * 86_400_000).toISOString(),
        registrationDeadlineAt: new Date(Date.now() + 45 * 86_400_000).toISOString(),
        timezoneLabel: "WIB",
      }),
    ).rejects.toThrow();
    expect(
      await client.query(anyApi.auth.getCurrentAdminAccess, { adminToken: operatorToken }),
    ).toBeNull();
    const renewedOperatorSession = await client.action(anyApi.auth.loginAdmin, {
      username: operatorUsername,
      password: operatorPassword,
    });
    operatorToken = renewedOperatorSession.token;
    await client.mutation(anyApi.auth.disableAdmin, { adminToken, accessId: operatorAccessId });
    await expect(
      client.mutation(anyApi.tournaments.setTournamentMatchSchedule, {
        ...operatorScheduleRequest,
        scheduledAt: overrideAt + 2 * 86_400_000,
        adminToken: operatorToken,
      }),
    ).rejects.toThrow();
    expect(
      await client.query(anyApi.auth.getCurrentAdminAccess, { adminToken: operatorToken }),
    ).toBeNull();

    client.setAuth(memberBToken);
    await expect(
      client.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken: "",
        matchId: targetMatch._id,
        scoreA: 0,
        scoreB: 1,
      }),
    ).rejects.toThrow();
    client.clearAuth();
    await expect(
      client.mutation(anyApi.tournamentParticipation.joinTournamentSolo, {
        clerkUserId: memberAId,
        roomId: mainEvent.roomId,
      }),
    ).rejects.toThrow("Unauthorized");

    await memberPage.goto(`/room/${mainEvent.roomCode}`);
    await expect(memberPage.getByText("Team Kamu")).toBeVisible();
    await expect(memberPage.getByText(assignedTeamName, { exact: true }).first()).toBeVisible();
    const memberLogo = memberPage.locator(`img[alt="Logo ${assignedTeamName}"]`).first();
    await expect(memberLogo).toBeVisible();
    expect(await memberLogo.getAttribute("src")).toMatch(/^\/team-logos\//);
    const rosterTrigger = memberPage
      .getByRole("button")
      .filter({ has: memberPage.locator(`img[alt="Logo ${assignedTeamName}"]`) })
      .first();
    await expect(rosterTrigger).toBeVisible();
    await rosterTrigger.click();
    const rosterDialog = memberPage.getByRole("dialog");
    await expect(rosterDialog).toBeVisible();
    await expect(rosterDialog.getByText(profileBInput.ingameNickname)).toBeVisible();
    await expect(rosterDialog.getByText("Mythic · 12 stars")).toBeVisible();
    await expect(rosterDialog.getByText("Utama Explaner · Cadangan Midlaner")).toBeVisible();
    const memberBAssignedRole = memberBParticipation.team.roster.find(
      (player: { isCurrentMember: boolean; assignedRole?: string | null }) =>
        player.isCurrentMember,
    )?.assignedRole;
    expect(memberBAssignedRole).toBeTruthy();
    await expect(rosterDialog.getByText(memberBAssignedRole, { exact: true })).toBeVisible();
    expect(await memberPage.locator("body").innerText()).not.toContain(profileBInput.whatsappName);
    await memberPage.reload();
    await expect(memberPage.getByText("Team Kamu")).toBeVisible();

    const publicTournamentUrl = `/tournament/${mainTournamentId}`;
    await memberPage.goto(publicTournamentUrl);
    await expect(memberPage.getByText(mainName, { exact: true })).toBeVisible();
    await expect(
      memberPage.getByRole("heading", { name: "Double Elimination", exact: true }),
    ).toBeVisible();
    await expect(memberPage.getByText(/Manual/).first()).toBeVisible();
    await expect(memberPage.getByText(/WIB/).first()).toBeVisible();
    const publicHtml = await memberPage.locator("body").innerText();
    expect(publicHtml).not.toContain(profileBInput.whatsappName);

    const rrEvent = await createApiEvent(
      client,
      adminToken,
      `${EVENT_PREFIX} ${runId} RR tie-break`,
      `T2E2E${runId}RR`,
      "round_robin_to_single",
      4,
      3,
      trackEvent,
    );
    const rrBeforeCapacityChange = await getAdminData(client, adminToken, rrEvent.tournamentId);
    const capacityPreview = await client.query(anyApi.tournaments.previewCapacityChange, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      capacity: 5,
      expectedRevision: rrBeforeCapacityChange.tournament.revision,
    });
    expect(capacityPreview).toMatchObject({
      canApply: true,
      currentCapacity: 4,
      nextCapacity: 5,
      targetPlayers: 25,
    });
    await client.mutation(anyApi.tournaments.applyCapacityChange, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      capacity: 5,
      expectedRevision: rrBeforeCapacityChange.tournament.revision,
      fingerprint: capacityPreview.fingerprint,
      confirm: true,
      reason: "Tournament V2 development E2E capacity scenario.",
    });
    expect((await getAdminData(client, adminToken, rrEvent.tournamentId)).room.maxPlayers).toBe(25);
    const rrFixtures = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
    });
    rrEvent.playerIds.push(...rrFixtures.playerIds);
    persist();
    await prepareRoster(client, adminToken, rrEvent.tournamentId);
    const rrData = await getAdminData(client, adminToken, rrEvent.tournamentId);
    const rrStageId = String(rrData.stages[0]._id);
    const rrPreview = await applyPublishStartStage(
      client,
      adminToken,
      rrEvent.tournamentId,
      rrStageId,
    );
    expect(rrPreview.groups).toHaveLength(1);
    expect(rrPreview.matches).toHaveLength(10);
    const rrParticipantData = await getAdminData(client, adminToken, rrEvent.tournamentId);
    const participantSeed = new Map(
      rrParticipantData.participants.map((participant: { _id: string; seed: number }) => [
        String(participant._id),
        participant.seed,
      ]),
    );
    const pairScores = new Map([
      ["1:2", { winnerSeed: 1, loserScore: 0 }],
      ["1:3", { winnerSeed: 3, loserScore: 1 }],
      ["1:4", { winnerSeed: 1, loserScore: 0 }],
      ["1:5", { winnerSeed: 1, loserScore: 0 }],
      ["2:3", { winnerSeed: 2, loserScore: 0 }],
      ["2:4", { winnerSeed: 2, loserScore: 0 }],
      ["2:5", { winnerSeed: 2, loserScore: 0 }],
      ["3:4", { winnerSeed: 3, loserScore: 0 }],
      ["3:5", { winnerSeed: 3, loserScore: 0 }],
      ["4:5", { winnerSeed: 4, loserScore: 0 }],
    ]);
    let rrAfter = await getAdminData(client, adminToken, rrEvent.tournamentId);
    for (const match of rrAfter.matches.filter(
      (row: { stageId: string }) => row.stageId === rrStageId,
    )) {
      const seedA = participantSeed.get(String(match.participantAId));
      const seedB = participantSeed.get(String(match.participantBId));
      const key = [seedA, seedB].sort((a, b) => a - b).join(":");
      const scorePlan = pairScores.get(key)!;
      const winnerIsA = seedA === scorePlan.winnerSeed;
      await client.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken,
        matchId: match._id,
        scoreA: winnerIsA ? 2 : scorePlan.loserScore,
        scoreB: winnerIsA ? scorePlan.loserScore : 2,
        confirmEarlyStart: true,
        expectedResultRevision: match.resultRevision ?? 0,
      });
    }
    rrAfter = await getAdminData(client, adminToken, rrEvent.tournamentId);
    const standings = rrAfter.standings.filter(
      (row: { stageId: string }) => row.stageId === rrStageId,
    );
    expect(standings).toHaveLength(5);
    const orderedSeeds = [...standings]
      .sort((a: { rank: number }, b: { rank: number }) => a.rank - b.rank)
      .map((row: { participantId: string }) => participantSeed.get(String(row.participantId)));
    expect(orderedSeeds.slice(0, 3)).toEqual([1, 2, 3]);
    const currentRr = await getAdminData(client, adminToken, rrEvent.tournamentId);
    const advancement = await client.query(anyApi.tournaments.previewAdvancement, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrStageId,
      expectedRevision: currentRr.tournament.revision,
    });
    expect(advancement.canAdvance).toBe(true);
    expect(advancement.qualifierIds).toHaveLength(2);
    const confirmed = await client.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrStageId,
      expectedRevision: currentRr.tournament.revision,
    });
    const rrFinalStage = currentRr.stages.find((stage: { order: number }) => stage.order === 2);
    const rrFinalPreview = await client.query(anyApi.tournaments.previewStage, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrFinalStage._id,
      expectedRevision: confirmed.revision,
    });
    await client.mutation(anyApi.tournaments.applyStage, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrFinalStage._id,
      expectedRevision: confirmed.revision,
      previewToken: rrFinalPreview.previewToken,
    });
    const rrAfterApply = await getAdminData(client, adminToken, rrEvent.tournamentId);
    await client.mutation(anyApi.tournaments.publishStage, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrFinalStage._id,
      expectedRevision: rrAfterApply.tournament.revision,
    });
    await client.mutation(anyApi.tournaments.startStage, {
      adminToken,
      tournamentId: rrEvent.tournamentId,
      stageId: rrFinalStage._id,
    });
    await simulateStage(client, adminToken, rrEvent.tournamentId, String(rrFinalStage._id));
    const completedRr = await getAdminData(client, adminToken, rrEvent.tournamentId);
    expect(completedRr.tournament.status).toBe("completed");
    await memberPage.goto(`/tournament/${rrEvent.tournamentId}`);
    const rrGroupStage = rrData.stages.find(
      (stage: { type: string }) => stage.type === "round_robin",
    );
    const rrFinalStageUi = rrData.stages.find(
      (stage: { type: string }) => stage.type === "single_elimination",
    );
    await expect(
      memberPage.getByRole("button", { name: rrGroupStage.name, exact: true }),
    ).toBeVisible();
    await memberPage.getByRole("button", { name: rrGroupStage.name, exact: true }).click();
    await expect(
      memberPage.getByRole("heading", { name: rrGroupStage.name, exact: true }),
    ).toBeVisible();
    await expect(memberPage.getByRole("table")).toBeVisible();
    await memberPage.getByRole("button", { name: rrFinalStageUi.name, exact: true }).click();
    await expect(
      memberPage.getByRole("heading", { name: rrFinalStageUi.name, exact: true }),
    ).toBeVisible();

    const rrOnlyEvent = await createApiEvent(
      client,
      adminToken,
      `${EVENT_PREFIX} ${runId} standalone round robin`,
      `T2E2E${runId}RO`,
      "round_robin",
      4,
      1,
      trackEvent,
    );
    const rrOnlyFixtures = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: rrOnlyEvent.tournamentId,
    });
    rrOnlyEvent.playerIds.push(...rrOnlyFixtures.playerIds);
    persist();
    await prepareRoster(client, adminToken, rrOnlyEvent.tournamentId);
    const rrOnlyData = await getAdminData(client, adminToken, rrOnlyEvent.tournamentId);
    expect(rrOnlyData.tournament.formatPreset).toBe("round_robin");
    const rrOnlyStage = rrOnlyData.stages[0];
    const rrOnlyPreview = await applyPublishStartStage(
      client,
      adminToken,
      rrOnlyEvent.tournamentId,
      String(rrOnlyStage._id),
    );
    expect(rrOnlyPreview.matches).toHaveLength(6);
    await simulateStage(client, adminToken, rrOnlyEvent.tournamentId, String(rrOnlyStage._id));
    let completedRrOnly = await getAdminData(client, adminToken, rrOnlyEvent.tournamentId);
    expect(completedRrOnly.stages[0].status).toBe("completed");
    if (completedRrOnly.tournament.status !== "completed") {
      await client.mutation(anyApi.tournaments.transition, {
        adminToken,
        tournamentId: rrOnlyEvent.tournamentId,
        event: "complete",
      });
      completedRrOnly = await getAdminData(client, adminToken, rrOnlyEvent.tournamentId);
    }
    expect(completedRrOnly.tournament.status).toBe("completed");
    const publicRrOnly = await client.query(anyApi.tournaments.getPublic, {
      tournamentId: rrOnlyEvent.tournamentId,
    });
    expect(publicRrOnly?.standings).toHaveLength(4);
    await memberPage.goto(`/tournament/${rrOnlyEvent.tournamentId}`);
    await expect(
      memberPage.getByRole("heading", { name: rrOnlyStage.name, exact: true }),
    ).toBeVisible();
    await expect(memberPage.getByRole("table")).toBeVisible();

    const seEvent = await createApiEvent(
      client,
      adminToken,
      `${EVENT_PREFIX} ${runId} single elimination`,
      `T2E2E${runId}SE`,
      "single_elimination",
      4,
      1,
      trackEvent,
    );
    const seFixtures = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: seEvent.tournamentId,
    });
    seEvent.playerIds.push(...seFixtures.playerIds);
    persist();
    await prepareRoster(client, adminToken, seEvent.tournamentId);
    const seData = await getAdminData(client, adminToken, seEvent.tournamentId);
    const seStageId = String(seData.stages[0]._id);
    await applyPublishStartStage(client, adminToken, seEvent.tournamentId, seStageId);
    await simulateStage(client, adminToken, seEvent.tournamentId, seStageId);
    expect((await getAdminData(client, adminToken, seEvent.tournamentId)).tournament.status).toBe(
      "completed",
    );
    await memberPage.goto(`/tournament/${seEvent.tournamentId}`);
    await expect(
      memberPage.getByRole("heading", { name: "Single Elimination", exact: true }),
    ).toBeVisible();

    const rrDoubleEvent = await createApiEvent(
      client,
      adminToken,
      `${EVENT_PREFIX} ${runId} round robin to double elimination`,
      `T2E2E${runId}RD`,
      "round_robin_to_double",
      8,
      1,
      trackEvent,
    );
    const rrDoubleFixtures = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
    });
    rrDoubleEvent.playerIds.push(...rrDoubleFixtures.playerIds);
    persist();
    await prepareRoster(client, adminToken, rrDoubleEvent.tournamentId);
    const rrDoubleData = await getAdminData(client, adminToken, rrDoubleEvent.tournamentId);
    expect(rrDoubleData.tournament.formatPreset).toBe("round_robin_to_double");
    const rrDoubleGroup = rrDoubleData.stages.find(
      (stage: { type: string }) => stage.type === "round_robin",
    );
    const rrDoubleFinal = rrDoubleData.stages.find(
      (stage: { type: string }) => stage.type === "double_elimination",
    );
    expect(rrDoubleGroup).toBeTruthy();
    expect(rrDoubleFinal).toBeTruthy();
    const rrDoublePreview = await applyPublishStartStage(
      client,
      adminToken,
      rrDoubleEvent.tournamentId,
      String(rrDoubleGroup._id),
    );
    expect(rrDoublePreview.matches).toHaveLength(28);
    await simulateStage(client, adminToken, rrDoubleEvent.tournamentId, String(rrDoubleGroup._id), {
      roundRobinHigherSeedWins: true,
    });
    const rrDoubleAfterGroup = await getAdminData(client, adminToken, rrDoubleEvent.tournamentId);
    const rrDoubleAdvancement = await client.query(anyApi.tournaments.previewAdvancement, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleGroup._id,
      expectedRevision: rrDoubleAfterGroup.tournament.revision,
    });
    expect(rrDoubleAdvancement.canAdvance).toBe(true);
    expect(rrDoubleAdvancement.qualifierIds).toHaveLength(4);
    const rrDoubleConfirmed = await client.mutation(anyApi.tournaments.confirmAdvancement, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleGroup._id,
      expectedRevision: rrDoubleAfterGroup.tournament.revision,
    });
    const rrDoubleFinalPreview = await client.query(anyApi.tournaments.previewStage, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleFinal._id,
      expectedRevision: rrDoubleConfirmed.revision,
    });
    await client.mutation(anyApi.tournaments.applyStage, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleFinal._id,
      expectedRevision: rrDoubleConfirmed.revision,
      previewToken: rrDoubleFinalPreview.previewToken,
    });
    let rrDoubleAfterApply = await getAdminData(client, adminToken, rrDoubleEvent.tournamentId);
    await client.mutation(anyApi.tournaments.publishStage, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleFinal._id,
      expectedRevision: rrDoubleAfterApply.tournament.revision,
    });
    await client.mutation(anyApi.tournaments.startStage, {
      adminToken,
      tournamentId: rrDoubleEvent.tournamentId,
      stageId: rrDoubleFinal._id,
    });
    await simulateStage(client, adminToken, rrDoubleEvent.tournamentId, String(rrDoubleFinal._id));
    rrDoubleAfterApply = await getAdminData(client, adminToken, rrDoubleEvent.tournamentId);
    expect(rrDoubleAfterApply.tournament.status).toBe("completed");
    await memberPage.goto(`/tournament/${rrDoubleEvent.tournamentId}`);
    await expect(
      memberPage.getByRole("button", { name: rrDoubleGroup.name, exact: true }),
    ).toBeVisible();
    await memberPage.getByRole("button", { name: rrDoubleGroup.name, exact: true }).click();
    await expect(
      memberPage.getByRole("heading", { name: rrDoubleGroup.name, exact: true }),
    ).toBeVisible();
    await expect(memberPage.getByRole("table")).toBeVisible();
    await memberPage.getByRole("button", { name: rrDoubleFinal.name, exact: true }).click();
    await expect(
      memberPage.getByRole("heading", { name: rrDoubleFinal.name, exact: true }),
    ).toBeVisible();

    for (const [label, gfWinner] of [
      ["upper champion", "upper"],
      ["lower champion", "lower"],
    ] as const) {
      const deEvent = await createApiEvent(
        client,
        adminToken,
        `${EVENT_PREFIX} ${runId} reset ${label}`,
        `T2E2E${runId}${label === "upper champion" ? "D1" : "D2"}`,
        "double_elimination",
        4,
        1,
        trackEvent,
      );
      const deFixtures = await client.mutation(anyApi.devE2EFixtures.seedRosterParticipants, {
        adminToken,
        tournamentId: deEvent.tournamentId,
      });
      deEvent.playerIds.push(...deFixtures.playerIds);
      persist();
      await prepareRoster(client, adminToken, deEvent.tournamentId);
      const deData = await getAdminData(client, adminToken, deEvent.tournamentId);
      const deStageId = String(deData.stages[0]._id);
      await applyPublishStartStage(client, adminToken, deEvent.tournamentId, deStageId);
      let deState = await getAdminData(client, adminToken, deEvent.tournamentId);
      const keyMap = new Map(
        deState.matches
          .filter((match: { stageId: string }) => match.stageId === deStageId)
          .map((match: { matchKey: string; _id: string; resultRevision?: number }) => [
            match.matchKey,
            match,
          ]),
      );
      for (const key of ["de-m1", "de-m2", "de-m3", "de-m4", "de-m5"]) {
        const match = keyMap.get(key);
        if (!match) throw new Error(`Double Elimination E2E stage did not include ${key}.`);
        await client.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken,
          matchId: match._id,
          scoreA: 1,
          scoreB: 0,
          confirmEarlyStart: true,
          expectedResultRevision: match.resultRevision ?? 0,
        });
      }
      const grandFinal = keyMap.get("de-m6");
      const reset = keyMap.get("de-gf-reset");
      if (!grandFinal || !reset)
        throw new Error("Double Elimination E2E stage is missing its grand final nodes.");
      await client.mutation(anyApi.tournaments.updateMatchResult, {
        adminToken,
        matchId: grandFinal._id,
        scoreA: gfWinner === "upper" ? 2 : 0,
        scoreB: gfWinner === "upper" ? 0 : 2,
        confirmEarlyStart: true,
        expectedResultRevision: grandFinal.resultRevision ?? 0,
      });
      deState = await getAdminData(client, adminToken, deEvent.tournamentId);
      const resetAfterFinal = deState.matches.find(
        (match: { _id: string }) => match._id === reset._id,
      );
      if (gfWinner === "upper") {
        expect(deState.tournament.status).toBe("completed");
        expect(resetAfterFinal.status).toBe("not_required");
      } else {
        expect(deState.tournament.status).not.toBe("completed");
        expect(resetAfterFinal.status).toBe("scheduled");
        await client.mutation(anyApi.tournaments.updateMatchResult, {
          adminToken,
          matchId: reset._id,
          scoreA: 2,
          scoreB: 0,
          confirmEarlyStart: true,
          expectedResultRevision: resetAfterFinal.resultRevision ?? 0,
        });
        const resetWinnerState = await getAdminData(client, adminToken, deEvent.tournamentId);
        expect(resetWinnerState.tournament.status).toBe("completed");
        const finalReset = resetWinnerState.matches.find(
          (match: { _id: string }) => match._id === reset._id,
        );
        expect(resetWinnerState.tournament.championParticipantId).toBe(
          finalReset.winnerParticipantId,
        );
      }
      await page.getByRole("button").filter({ hasText: deEvent.name }).first().click();
      await expect(page.getByText("Grand Final Reset", { exact: true }).first()).toBeVisible();
      await memberPage.goto(`/tournament/${deEvent.tournamentId}`);
      await expect(
        memberPage.getByRole("heading", { name: "Double Elimination", exact: true }),
      ).toBeVisible();
    }

    const publicMainAfter = await client.query(anyApi.tournaments.getPublishedBracketForRoom, {
      roomCode: mainEvent.roomCode,
    });
    expect(publicMainAfter.state).toBe("published");
    await expect(
      memberPage.getByRole("heading", { name: "Double Elimination", exact: true }),
    ).toBeVisible();

    await simulateStage(client, adminToken, mainTournamentId, stageId);
    const completedMain = await getAdminData(client, adminToken, mainTournamentId);
    expect(completedMain.tournament.status).toBe("completed");
    expect(
      completedMain.matches.find((match: { _id: string }) => match._id === targetMatch._id),
    ).toMatchObject({ scheduledAt: overrideAt, scheduleSource: "manual", status: "finished" });
    await page.goto(`/admin/tournaments/${mainTournamentId}?tab=settings`);
    let archiveConfirmation = "";
    page.once("dialog", async (dialog) => {
      archiveConfirmation = dialog.message();
      await dialog.accept();
    });
    await page.getByRole("button", { name: "Archive Tournament Instance" }).click();
    expect(archiveConfirmation).toMatch(/Archive tournament/i);
    await expect(page.getByText("Tournament diarsipkan.")).toBeVisible();
    const archivedMain = await getAdminData(client, adminToken, mainTournamentId);
    expect(archivedMain.tournament).toMatchObject({
      status: "archived",
      archivedFromStatus: "completed",
    });
    expect(pageErrors).toEqual([]);
  } catch (error) {
    cleanupError =
      error instanceof Error
        ? safeRuntimeMessage(error.message).replace(/[A-Fa-f0-9]{64}/g, "[redacted]")
        : "unknown E2E error";
    throw error;
  } finally {
    client.clearAuth();
    try {
      if (adminToken && operatorAdminId) {
        await client.mutation(anyApi.auth.deleteAdmin, { adminToken, id: operatorAdminId });
      }
      if (adminToken) {
        let eventCleanupComplete = true;
        for (const event of [...events].reverse()) {
          if (!event.tournamentId || !event.roomId) {
            const recovered = await client.query(anyApi.devE2EFixtures.findTestEventByRoomCode, {
              adminToken,
              roomCode: event.roomCode,
            });
            if (!recovered) {
              if (event.creationAttempted) {
                cleanupError = `Attempted E2E event could not be recovered by room code ${event.roomCode}.`;
                eventCleanupComplete = false;
              }
              continue;
            }
            event.tournamentId = String(recovered.tournamentId);
            event.roomId = String(recovered.roomId);
            persist();
          }
          const cleanupReadback = await getAdminData(client, adminToken, event.tournamentId);
          if (
            !cleanupReadback.tournament.name.startsWith(EVENT_PREFIX) ||
            String(cleanupReadback.room._id) !== event.roomId
          ) {
            cleanupError = "Refusing E2E cleanup after the tournament/room namespace check failed.";
            eventCleanupComplete = false;
            break;
          }
          const cleanupPlayerIds = [
            ...new Set([
              ...event.playerIds,
              ...cleanupReadback.playerCandidates.map((player: { _id: string }) => player._id),
              ...cleanupReadback.waitlistCandidates.map((player: { _id: string }) => player._id),
            ]),
          ];
          const cleanup = await client.mutation(anyApi.devE2EFixtures.cleanupDevE2EFixtures, {
            adminToken,
            tournamentId: event.tournamentId,
            roomId: event.roomId,
            playerIds: cleanupPlayerIds,
            clerkUserIds: event.clerkUserIds,
          });
          expect(cleanup.deletedRoom).toBe(true);
          expect(
            await client.query(anyApi.tournaments.getPublic, { tournamentId: event.tournamentId }),
          ).toBeNull();
          await expect(
            client.query(anyApi.rooms.getRoomByCode, { roomCode: event.roomCode.toLowerCase() }),
          ).resolves.toBeNull();
        }
        if (eventCleanupComplete) {
          client.setAuth(memberAToken || memberBToken);
          if (memberAToken && profileAId) {
            await expect(
              client.query(anyApi.profiles.getMyProfile, { clerkUserId: memberAId }),
            ).resolves.toBeNull();
          }
          if (memberBToken && profileBId) {
            client.setAuth(memberBToken);
            await expect(
              client.query(anyApi.profiles.getMyProfile, { clerkUserId: memberBId }),
            ).resolves.toBeNull();
          }
          client.clearAuth();
          fixtureCleanupVerified = true;
        }
      }
    } catch (error) {
      cleanupError =
        error instanceof Error
          ? safeRuntimeMessage(error.message).replace(/[A-Fa-f0-9]{64}/g, "[redacted]")
          : "unknown cleanup error";
      fixtureCleanupVerified = false;
    } finally {
      persist();
      if (memberPage) await memberPage.close();
      await clientWrapper.close();
    }
  }
  if (cleanupError && !fixtureCleanupVerified) {
    throw new Error(`E2E cleanup verification failed: ${safeRuntimeMessage(cleanupError)}`);
  }
});
