// Tournament / bracket fixtures (synthetic, sanitized). Harness only.
const teams = ["Kerja Bakti Turtle", "Kredit Immortal", "Push Rank RT", "Anak Kos Squad"];
const participants = teams.map((name, i) => ({
  _id: `tp${i + 1}`,
  displayName: name,
  seed: i + 1,
  teamIdentity: undefined,
}));
const elimMatches = [
  {
    _id: "m1",
    matchKey: "r1m1",
    round: 1,
    matchNumber: 1,
    participantAId: "tp1",
    participantBId: "tp4",
    scoreA: 2,
    scoreB: 0,
    winnerParticipantId: "tp1",
    status: "finished",
    nextMatchKey: "r2m1",
    nextSlot: "A",
  },
  {
    _id: "m2",
    matchKey: "r1m2",
    round: 1,
    matchNumber: 2,
    participantAId: "tp2",
    participantBId: "tp3",
    scoreA: 1,
    scoreB: 2,
    winnerParticipantId: "tp3",
    status: "finished",
    nextMatchKey: "r2m1",
    nextSlot: "B",
  },
  {
    _id: "m3",
    matchKey: "r2m1",
    round: 2,
    matchNumber: 3,
    participantAId: "tp1",
    participantBId: "tp3",
    status: "scheduled",
  },
].map((m) => ({ ...m, stageId: "s1" }));
const rrMatches = [
  {
    _id: "g1",
    round: 1,
    matchNumber: 1,
    group: "A",
    participantAId: "tp1",
    participantBId: "tp2",
    scoreA: 1,
    scoreB: 0,
    winnerParticipantId: "tp1",
    status: "finished",
  },
  {
    _id: "g2",
    round: 1,
    matchNumber: 2,
    group: "A",
    participantAId: "tp3",
    participantBId: "tp4",
    status: "scheduled",
  },
].map((m) => ({ ...m, stageId: "s0" }));

const getPublic = {
  tournament: {
    _id: "t1",
    name: "PLP Cup Season 4",
    status: "in_progress",
    activeStageId: "s1",
    participantMode: "team",
  },
  room: { roomCode: "R1", title: "Mabar Jumat" },
  participants,
  stages: [
    { _id: "s0", name: "Group Stage", order: 1, type: "round_robin", status: "completed" },
    { _id: "s1", name: "Playoff", order: 2, type: "single_elimination", status: "in_progress" },
  ],
  matches: [...rrMatches, ...elimMatches],
  standings: [
    {
      stageId: "s0",
      group: "A",
      participantId: "tp1",
      displayName: teams[0],
      rank: 1,
      played: 1,
      wins: 1,
      losses: 0,
      points: 3,
      scoreDiff: 1,
    },
    {
      stageId: "s0",
      group: "A",
      participantId: "tp2",
      displayName: teams[1],
      rank: 2,
      played: 1,
      wins: 0,
      losses: 1,
      points: 0,
      scoreDiff: -1,
    },
  ],
};

const room = (code: string, title: string, status: string, createdAt: number) => ({
  _id: `room-${code}`,
  roomCode: code,
  title,
  status,
  matchTime: "20.00",
  registrationDeadline: "",
  maxPlayers: 20,
  closedMessage: "",
  createdAt,
  updatedAt: createdAt,
  matchAt: "2026-12-04T13:00:00.000Z",
});
const bracketBoard = {
  bracket: {
    _id: "b1",
    roomCode: "R1",
    title: "Mabar Jumat",
    mode: "team",
    status: "Finished",
    championTeamName: teams[0],
    tournamentFormat: "single_elimination",
    createdAt: 1,
    updatedAt: 1,
  },
  matches: [
    {
      _id: "bm1",
      bracketId: "b1",
      roomCode: "R1",
      round: 1,
      matchNumber: 1,
      teamAName: teams[0],
      teamBName: teams[3],
      teamAScore: 2,
      teamBScore: 0,
      winnerTeamName: teams[0],
      status: "Finished",
      createdAt: 1,
      updatedAt: 1,
    },
    {
      _id: "bm2",
      bracketId: "b1",
      roomCode: "R1",
      round: 1,
      matchNumber: 2,
      byeTeamName: teams[1],
      status: "Bye",
      createdAt: 1,
      updatedAt: 1,
    },
    {
      _id: "bm3",
      bracketId: "b1",
      roomCode: "R1",
      round: 2,
      matchNumber: 3,
      teamAName: teams[0],
      teamBName: teams[1],
      teamAScore: 2,
      teamBScore: 1,
      winnerTeamName: teams[0],
      status: "Finished",
      createdAt: 1,
      updatedAt: 1,
    },
  ],
  standings: [],
};
const players = teams.flatMap((team, t) =>
  ["Pak A", "Pak B"].map((n, i) => ({
    _id: `pl${t}${i}`,
    name: `${n}${t}`,
    nickname: `${n}${t}`,
    mainRole: "Mid",
    secondaryRole: "",
    rank: "Epic",
    status: "Registered",
    isValid: true,
    createdAt: 1,
    updatedAt: 1,
    teamName: team,
  })),
);

export default {
  "tournaments:getPublic": getPublic,
  "brackets:getBracketBoard": bracketBoard,
  "brackets:listBrackets": [bracketBoard.bracket],
  "players:listPlayersByRoom": players,
};

// Room fixtures may also be defined by the rooms area; only fill gaps.
export function applyScenario(f: Record<string, unknown>, scenario: string) {
  f["rooms:getRoomByCode"] ??= room("R1", "Mabar Jumat", "Finished", 2);
  f["rooms:listRooms"] ??= [
    room("R1", "Mabar Jumat", "Finished", 2),
    room("R2", "Mabar Sabtu", "Open", 3),
  ];
  if (scenario === "empty") {
    f["tournaments:getPublic"] = null;
    f["brackets:getBracketBoard"] = { bracket: null, matches: [], standings: [] };
    f["rooms:listRooms"] = [];
  }
}
