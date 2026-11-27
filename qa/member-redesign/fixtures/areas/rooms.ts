// Rooms + room detail fixtures (synthetic, sanitized). Harness only.
const base = {
  status: "Open",
  closedMessage: "Pendaftaran sudah ditutup.",
  timezoneLabel: "WIB",
  ogImageUrl: null,
  winnerPhotoLandscapeUrl: null,
  winnerPhotoPortraitUrl: null,
  updatedAt: 1,
};
const rooms = [
  {
    ...base,
    _id: "room1",
    roomCode: "c4g5jm",
    title: "testroom",
    matchTime: "20.00",
    registrationDeadline: "23.00",
    matchAt: "2027-01-18T13:00:00.000Z",
    registrationDeadlineAt: "2027-01-17T16:00:00.000Z",
    maxPlayers: 50,
    createdAt: 3,
    validPlayerCount: 15,
  },
  {
    ...base,
    _id: "room2",
    roomCode: "testing",
    title: "TESTING ROOM",
    status: "Closed",
    matchTime: "21.00",
    registrationDeadline: "20.50",
    maxPlayers: 50,
    createdAt: 2,
    validPlayerCount: 0,
  },
];
const player = (n: number, mainRole: string, rank: string) => ({
  _id: `p${n}`,
  name: "Player disamarkan",
  nickname: `Player ${n}`,
  mainRole,
  secondaryRole: "",
  rank,
  status: "Ready",
  isValid: true,
  createdAt: n,
  updatedAt: n,
});

export default {
  "rooms:listRoomsWithCounts": rooms,
  "rooms:getRoomByCode": rooms[0],
  "roomTournamentSummary:getForRoom": {
    tournamentName: "testroom",
    participantMode: "team",
    tournamentStatus: "registration_closed",
    registrationStatus: "closed",
    registrationDeadline: "2027-01-17T16:00:00.000Z",
    teamGenerationExpectation: "after_registration_closes",
  },
  // REFINE-01: registered solo member (Pen rGeit "Kamu sudah terdaftar").
  "tournamentParticipation:getMyTournamentParticipation": {
    isLoggedIn: true,
    memberProfile: {
      whatsappName: "081200000000",
      ingameNickname: "Nickname MLBB",
      mainRole: "Mid",
      currentRank: "Mythical Honor",
    },
    participant: { isValid: true },
    preferredTeammates: [],
    assignedTeam: null,
    team: null,
    tournamentMode: "team",
    participationMode: "solo",
    status: "joined",
    registrationPolicy: "solo_v2",
    registrationState: "main",
    canEdit: false,
    canLeave: true,
  },
  "tournamentParticipation:listMemberPickerOptions": [
    { _id: "m1", ingameNickname: "Player 1", mainRole: "EXP", currentRank: "Mythic" },
    { _id: "m2", ingameNickname: "Player 2", mainRole: "Roam", currentRank: "Legend" },
  ],
  "tournamentResponses:getMyResponse": { response: "yes" },
  "attendance:getMyAttendance": null,
  "players:getValidPlayerCountByRoom": 15,
  "players:listPlayersByRoom": [
    player(1, "Mid", "Mythical Honor"),
    player(2, "EXP", "Mythic"),
    player(3, "Roam", "Legend"),
  ],
  "brackets:getBracketBoard": { bracket: null, matches: [] },
  "tournaments:getPublishedBracketForRoom": { state: "unpublished" },
} satisfies Record<string, unknown>;

export function applyScenario(f: Record<string, unknown>, scenario: string) {
  // ?state=join: legacy (non solo_v2) participation with team join allowed, picker reachable.
  if (scenario === "join") {
    const view = f["tournamentParticipation:getMyTournamentParticipation"] as Record<string, unknown>;
    f["tournamentParticipation:getMyTournamentParticipation"] = {
      ...view,
      registrationPolicy: undefined,
      status: "not_joined",
      participationMode: null,
      canEdit: true,
      canLeave: false,
      teamJoinEnabled: true,
    };
    return;
  }
  if (scenario !== "empty") return;
  f["rooms:listRoomsWithCounts"] = [];
  f["rooms:getRoomByCode"] = null;
  f["players:listPlayersByRoom"] = [];
}
