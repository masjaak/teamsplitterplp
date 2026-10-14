import { BRANDED_TEAMS } from "../../src/lib/branded-teams";
import { buildDoubleEliminationStructure } from "../../convex/double_elim_builder";

export const fixtureMemberProfile = {
  _id: "profiles:offline-route-smoke-member",
  clerkUserId: "offline-route-smoke-member",
  displayName: "PLP Offline Fixture",
  whatsappName: "PLP Offline Fixture",
  ingameNickname: "PLP Offline Fixture",
  ingameNicknameDisplay: "PLP Offline Fixture",
  registrationMode: "solo",
  memberStatus: "verified_member",
  mainRole: "Mid",
  currentRank: "Mythical Honor",
  mobileLegendId: "123456789",
  mlbbId: "123456789",
  mlbbServerId: "1234",
  participationStatus: "active",
  moderationStatus: "normal",
  province: "DKI Jakarta",
  cityOrRegency: "Jakarta Selatan",
  reasonToJoin: "Offline route-smoke fixture",
  cultureConsent: true,
  createdAt: Date.parse("2026-10-01T00:00:00Z"),
  updatedAt: Date.parse("2026-10-01T00:00:00Z"),
  submittedAt: Date.parse("2026-10-01T00:00:00Z"),
};

const now = Date.parse("2027-01-01T00:00:00Z");
const roles = ["Roamer", "Jungler", "Midlaner", "Goldlaner", "Explaner"];
const teams = BRANDED_TEAMS.slice(0, 4).map((identity, index) => ({
  _id: `team-${index + 1}`,
  participantId: `team-${index + 1}`,
  tournamentId: "fixture-cup",
  sourceType: "team",
  sourceTeamName: identity.name,
  displayName: identity.name,
  name: identity.name,
  status: "selected",
  seed: index + 1,
  group: "A",
  catalogIdentity: identity,
  teamIdentity: identity,
  logoSrc: identity.logoSrc,
  memberCount: 5,
  readiness: "complete",
  rosterPlayerIds: roles.map((_, role) => `player-${index * 5 + role + 1}`),
  roster: roles.map((role, slot) => ({
    playerId: `player-${index * 5 + slot + 1}`,
    displayName: `PLP Member ${index * 5 + slot + 1}`,
    nickname: `Nick${index * 5 + slot + 1}`,
    primaryRole: role,
    secondaryRole: roles[(slot + 1) % 5],
    rank: slot === 0 ? "Mythical Immortal" : "Mythical Honor",
    rankStars: slot === 0 ? 110 : 30 + index,
    assignedRole: role,
    fallbackUsed: false,
  })),
}));
const de = buildDoubleEliminationStructure(
  teams.map((team) => team._id),
  { grandFinalReset: true },
);
const byNumber = new Map(
  de.matches.map((match) => [
    match.matchNumber,
    match.isGrandFinalReset ? "de-gf-reset" : `de-m${match.matchNumber}`,
  ]),
);
export const fixtureMatches = de.matches.map((match) => ({
  _id: byNumber.get(match.matchNumber)!,
  matchKey: byNumber.get(match.matchNumber)!,
  tournamentId: "fixture-cup",
  stageId: "fixture-stage",
  round: match.round,
  matchNumber: match.matchNumber,
  bracketSection: match.section,
  participantAId: match.teamA,
  participantBId: match.teamB,
  status: match.isGrandFinalReset ? "conditional" : "scheduled",
  scheduledAt: Date.parse("2027-01-10T13:00:00Z") + (match.matchNumber - 1) * 7200000,
  scheduleRevision: 1,
  scheduleSource: match.matchNumber === 2 ? "manual" : "auto",
  bestOf: match.section === "grand_final" ? 3 : 1,
  revision: 1,
  nextMatchKey: byNumber.get(match.nextMatchNumber!),
  nextSlot: match.nextSlot,
  loserNextMatchKey: byNumber.get(match.loserNextMatchNumber!),
  loserNextSlot: match.loserNextSlot,
  scoreCapability: {
    canEditScore: Boolean(match.teamA && match.teamB),
    canCorrectScore: false,
    reason: match.teamA && match.teamB ? undefined : "Menunggu pertandingan sebelumnya.",
  },
}));
export const fixtureData = {
  tournament: {
    _id: "fixture-cup",
    roomId: "fixture-room",
    name: "PLP Community Cup · Season V2",
    status: "ongoing",
    registrationPolicy: "solo_v2",
    rosterStatus: "locked",
    participantMode: "team",
    teamSize: 5,
    formatPreset: "double_elimination",
    revision: 1,
    activeStageId: "fixture-stage",
    createdAt: now,
    updatedAt: now,
    createdBy: "QA",
    updatedBy: "QA",
  },
  room: {
    _id: "fixture-room",
    roomCode: "plp-fixture-cup",
    title: "PLP Community Cup",
    status: "Closed",
    maxPlayers: 20,
    registrationDeadline: "9 Januari",
    registrationDeadlineAt: "2027-01-09T12:00:00Z",
    registrationStartsAt: "2027-01-01T00:00:00Z",
    matchTime: "20:00 WIB",
    matchAt: "2027-01-10T13:00:00Z",
    timezoneLabel: "WIB",
    closedMessage: "Pendaftaran ditutup",
    createdAt: now,
    updatedAt: now,
  },
  participants: teams,
  stages: [
    {
      _id: "fixture-stage",
      order: 1,
      type: "double_elimination",
      name: "Double Elimination",
      status: "active",
      config: { bestOf: 1, finalBestOf: 3, grandFinalReset: true },
      revision: 1,
      appliedRevision: 1,
      participantIds: teams.map((team) => team._id),
    },
  ],
  matches: fixtureMatches,
  startReadiness: {
    canStart: false,
    blockers: ["Tournament sudah berjalan."],
    warnings: [],
    requiresConfirmation: false,
    participantCount: 4,
    matchCount: 7,
  },
  teamReadiness: {
    canGenerateBracket: true,
    selectedTeamIds: teams.map((team) => team._id),
    selectedTeamCount: 4,
    requiredTeamSize: 5,
    expectedCompleteTeamCount: 4,
    assignedUniqueParticipantCount: 20,
    completeTeamCount: 4,
    incompleteTeamCount: 0,
    unassignedEligibleCount: 0,
    eligibleParticipantCount: 20,
    rosterMemberTotal: 20,
    missingMemberSlots: 0,
    duplicateAssignmentCount: 0,
    duplicateIdentityCount: 0,
    rosterFingerprint: "offline-fixture-roster-v1",
    blockers: [],
    warnings: [],
    unassignedMembers: [],
  },
  registration: { state: "closed", reason: "manual" },
  activity: [],
  matchHistory: [],
  standings: [],
  teamCandidates: teams,
  playerCandidates: teams.flatMap((team) =>
    team.roster.map((player) => ({
      _id: player.playerId,
      name: player.displayName,
      nickname: player.nickname,
      mainRole: player.primaryRole,
      secondaryRole: player.secondaryRole,
      rank: player.rank,
      rankStars: player.rankStars,
      status: "Ready",
      isValid: true,
      eligible: true,
      tournamentRegistrationState: "main",
    })),
  ),
  waitlistCandidates: roles.map((role, index) => ({
    _id: `wait-${index + 1}`,
    name: `Reserve ${index + 1}`,
    nickname: `Reserve${index + 1}`,
    mainRole: role,
    secondaryRole: roles[(index + 1) % 5],
    rank: "Mythic",
    rankStars: 20,
    status: "waitlist",
    isValid: true,
    eligible: true,
    tournamentRegistrationState: "waitlist",
    tournamentQueueOrder: index + 1,
  })),
};
export const fixtureList = [
  {
    ...fixtureData.tournament,
    room: fixtureData.room,
    registration: fixtureData.registration,
    participantCount: 4,
    targetPlayers: 20,
    mainRegistrationCount: 20,
    eligibleMainCount: 20,
    waitlistCount: 5,
    currentStage: fixtureData.stages[0],
  },
  {
    ...fixtureData.tournament,
    _id: "fixture-registration",
    name: "PLP Weekend Cup",
    status: "registration_open",
    rosterStatus: "pending",
    participantCount: 0,
    targetPlayers: 160,
    mainRegistrationCount: 125,
    eligibleMainCount: 125,
    waitlistCount: 0,
    room: { ...fixtureData.room, maxPlayers: 160 },
    registration: { state: "open" },
  },
  {
    ...fixtureData.tournament,
    _id: "fixture-draft",
    name: "Friendly Match · Januari",
    status: "draft",
    participantCount: 0,
    targetPlayers: 40,
    mainRegistrationCount: 0,
    eligibleMainCount: 0,
    waitlistCount: 0,
    registration: { state: "closed" },
  },
  {
    ...fixtureData.tournament,
    _id: "fixture-complete",
    name: "PLP Invitational · Arsip",
    status: "completed",
    participantCount: 4,
    targetPlayers: 20,
    mainRegistrationCount: 20,
    eligibleMainCount: 20,
    waitlistCount: 0,
  },
  {
    ...fixtureData.tournament,
    _id: "fixture-archived",
    name: "PLP Community Cup · Season IV",
    status: "archived",
    archivedFromStatus: "completed",
    rosterStatus: "locked",
    participantCount: 4,
    targetPlayers: 20,
    mainRegistrationCount: 20,
    eligibleMainCount: 20,
    waitlistCount: 0,
    room: { ...fixtureData.room, status: "Archived" },
    registration: { state: "closed" },
    currentStage: { ...fixtureData.stages[0], status: "completed" },
  },
];
export const generationPreview = {
  expectedRevision: 1,
  fingerprint: "fixture-preview",
  teamCount: 4,
  assignedPlayerCount: 20,
  averageScore: 750000,
  scoreGap: 4000,
  warnings: ["Fixture terisolasi. Persetujuan belum disimpan."],
  teams: teams.map((team, index) => ({
    teamIndex: index + 1,
    teamName: team.name,
    teamIdentity: team.catalogIdentity,
    totalScore: 750000 + index * 1000,
    averageScore: 750000,
    scoreGapFromAverage: index * 1000,
    roleCoverage: roles,
    players: team.roster,
  })),
};

const roundRobinMatches = [
  [0, 1, 2, 0],
  [2, 3, 1, 2],
  [0, 2, 2, 1],
  [1, 3, 2, 0],
  [0, 3, 2, 0],
  [1, 2, 1, 2],
].map(([a, b, scoreA, scoreB], index) => ({
  _id: `rr-m${index + 1}`,
  matchKey: `rr-m${index + 1}`,
  tournamentId: fixtureData.tournament._id,
  stageId: "fixture-stage",
  group: "A",
  round: Math.floor(index / 2) + 1,
  matchNumber: index + 1,
  participantAId: teams[a].participantId,
  participantBId: teams[b].participantId,
  scoreA,
  scoreB,
  winnerParticipantId: scoreA > scoreB ? teams[a].participantId : teams[b].participantId,
  status: "finished",
  bestOf: 3,
  scheduledAt: Date.parse("2027-01-10T13:00:00Z") + index * 3_600_000,
  scheduleSource: index === 1 ? "manual" : "auto",
  scheduleRevision: 1,
  resultRevision: 1,
}));

const singleEliminationMatches = [
  {
    ...fixtureMatches[0],
    _id: "se-m1",
    matchKey: "se-m1",
    round: 1,
    matchNumber: 1,
    participantAId: teams[0].participantId,
    participantBId: teams[1].participantId,
    nextMatchKey: "se-final",
    nextSlot: "A",
  },
  {
    ...fixtureMatches[1],
    _id: "se-m2",
    matchKey: "se-m2",
    round: 1,
    matchNumber: 2,
    participantAId: teams[2].participantId,
    participantBId: teams[3].participantId,
    nextMatchKey: "se-final",
    nextSlot: "B",
  },
  {
    ...fixtureMatches[2],
    _id: "se-final",
    matchKey: "se-final",
    round: 2,
    matchNumber: 3,
    participantAId: undefined,
    participantBId: undefined,
    nextMatchKey: undefined,
    nextSlot: undefined,
  },
];

function completedMatches(resetRequired = false) {
  const grandFinal = fixtureMatches.find(
    (match) => match.bracketSection === "grand_final" && match.round === 1,
  );
  return fixtureMatches.map((match) => {
    if (match.matchKey === "de-gf-reset") {
      return {
        ...match,
        participantAId: teams[0].participantId,
        participantBId: teams[1].participantId,
        status: resetRequired ? "finished" : "not_required",
        scoreA: resetRequired ? 1 : undefined,
        scoreB: resetRequired ? 0 : undefined,
        winnerParticipantId: resetRequired ? teams[0].participantId : undefined,
        loserParticipantId: resetRequired ? teams[1].participantId : undefined,
      };
    }
    if (match.matchKey === grandFinal?.matchKey) {
      return {
        ...match,
        participantAId: teams[0].participantId,
        participantBId: teams[1].participantId,
        status: "finished",
        scoreA: 2,
        scoreB: resetRequired ? 0 : 1,
        winnerParticipantId: teams[0].participantId,
        loserParticipantId: teams[1].participantId,
      };
    }
    return {
      ...match,
      status: match.status === "conditional" ? "not_required" : "finished",
      scoreA: match.participantAId ? 1 : undefined,
      scoreB: match.participantBId ? 0 : undefined,
    };
  });
}

export function fixtureDataForState(state = "ongoing") {
  if (state === "registration" || state === "waitlist" || state === "generationPreview") {
    const entrantTeams = state === "registration" ? teams.slice(0, 3) : teams;
    const playerCandidates = entrantTeams.flatMap((team) =>
      team.roster.map((player) => ({
        _id: player.playerId,
        name: player.displayName,
        nickname: player.nickname,
        mainRole: player.primaryRole,
        secondaryRole: player.secondaryRole,
        rank: player.rank,
        rankStars: player.rankStars,
        status: "Ready",
        isValid: true,
        eligible: true,
        tournamentRegistrationState: "main",
      })),
    );
    return {
      ...fixtureData,
      tournament: {
        ...fixtureData.tournament,
        status: state === "registration" ? "registration_open" : "registration_closed",
        rosterStatus: "pending",
      },
      room: {
        ...fixtureData.room,
        status: state === "registration" ? "Open" : "Closed",
        maxPlayers: 20,
      },
      registration: {
        state: state === "registration" ? "open" : "closed",
        reason: state === "registration" ? "not_started" : "manual",
      },
      stages: [{ ...fixtureData.stages[0], status: "draft" }],
      participants: [],
      matches: [],
      teamCandidates: [],
      playerCandidates,
      teamReadiness: {
        ...fixtureData.teamReadiness,
        canGenerateBracket: state !== "registration",
        selectedTeamIds: [],
        selectedTeamCount: 0,
        requiredTeamSize: 5,
        expectedCompleteTeamCount: Math.floor(playerCandidates.length / 5),
        completeTeamCount: 0,
        incompleteTeamCount: 0,
        eligibleParticipantCount: playerCandidates.length,
        assignedUniqueParticipantCount: 0,
        unassignedEligibleCount: playerCandidates.length,
        rosterMemberTotal: 0,
        missingMemberSlots: 20,
        duplicateAssignmentCount: 0,
        duplicateIdentityCount: 0,
        rosterFingerprint: "offline-fixture-unlocked-roster-v1",
        blockers:
          state === "registration"
            ? ["Kuota peserta utama harus tepat 20 sebelum roster dibuat."]
            : [],
        unassignedMembers: playerCandidates,
      },
    };
  }

  if (state === "review") {
    return {
      ...fixtureData,
      tournament: {
        ...fixtureData.tournament,
        status: "registration_closed",
        rosterStatus: "review",
      },
      registration: { state: "closed", reason: "manual" },
      stages: [{ ...fixtureData.stages[0], status: "configured" }],
      matches: [],
      teamReadiness: { ...fixtureData.teamReadiness, canGenerateBracket: true },
    };
  }

  if (state === "roundRobin") {
    return {
      ...fixtureData,
      tournament: { ...fixtureData.tournament, formatPreset: "round_robin" },
      stages: [{ ...fixtureData.stages[0], type: "round_robin", name: "Round Robin" }],
      matches: roundRobinMatches,
      standings: teams.map((team, index) => ({
        stageId: "fixture-stage",
        participantId: team.participantId,
        displayName: team.name,
        group: "A",
        played: 3,
        wins: [2, 1, 2, 1][index],
        losses: [1, 2, 1, 2][index],
        points: [6, 3, 6, 3][index],
        scoreDiff: [4, -2, 2, -4][index],
        rank: index + 1,
      })),
    };
  }

  if (state === "singleElimination") {
    return {
      ...fixtureData,
      tournament: { ...fixtureData.tournament, formatPreset: "single_elimination" },
      stages: [
        { ...fixtureData.stages[0], type: "single_elimination", name: "Single Elimination" },
      ],
      matches: singleEliminationMatches,
    };
  }

  if (state === "grandFinalReset") {
    const matches = fixtureMatches.map((match) => {
      if (match.bracketSection === "grand_final" && match.round === 1) {
        return {
          ...match,
          participantAId: teams[0].participantId,
          participantBId: teams[1].participantId,
          status: "finished",
          scoreA: 1,
          scoreB: 2,
          winnerParticipantId: teams[1].participantId,
          loserParticipantId: teams[0].participantId,
          resultRevision: 1,
          scoreCapability: { canEditScore: false, canCorrectScore: true },
        };
      }
      if (match.matchKey === "de-gf-reset") {
        return {
          ...match,
          participantAId: teams[1].participantId,
          participantBId: teams[0].participantId,
          status: "scheduled",
          scoreCapability: { canEditScore: true, canCorrectScore: false },
        };
      }
      return match;
    });
    return { ...fixtureData, matches };
  }

  if (state === "completed" || state === "archived") {
    return {
      ...fixtureData,
      tournament: {
        ...fixtureData.tournament,
        status: state === "archived" ? "archived" : "completed",
        archivedAt: state === "archived" ? Date.parse("2027-02-01T12:00:00Z") : undefined,
        archivedFromStatus: state === "archived" ? "completed" : undefined,
        completedAt: Date.parse("2027-01-12T12:00:00Z"),
        championParticipantId: teams[0].participantId,
      },
      stages: [{ ...fixtureData.stages[0], status: "completed" }],
      matches: completedMatches(false),
    };
  }

  return fixtureData;
}
