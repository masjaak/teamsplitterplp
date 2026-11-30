// Member Event Hub on the real room page with synthetic fixtures (harness only, not
// authenticated E2E). ?hub=ongoing|completed|invite|solo selects the member scenario.
import { createElement } from "react";
import { RoomRegistrationPage } from "@/features/room/RoomRegistrationPage";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

const hub = new URLSearchParams(location.search).get("hub") ?? "ongoing";
const logo = "/apple-touch-icon-v4.png";
const member = (id: string) => ({ _id: id, ingameNickname: `Pemain ${id}`, avatar: null });
const at = (day: number, hour: number) => Date.UTC(2027, 0, day, hour - 7);

const status = hub === "completed" ? "completed" : hub === "invite" ? "registration_open" : "ongoing";
const squadEvent = hub !== "solo";
const room = {
  _id: "room-hub",
  roomCode: "squadclash",
  title: "Squad Clash Season 4",
  status: hub === "invite" ? "Open" : "Closed",
  closedMessage: "Pendaftaran sudah ditutup.",
  timezoneLabel: "WIB",
  ogImageUrl: "/og-image.png",
  matchTime: "19.00",
  registrationDeadline: "23.00",
  matchAt: "2027-01-18T12:00:00.000Z",
  registrationDeadlineAt: "2027-01-17T16:00:00.000Z",
  maxPlayers: 40,
  createdAt: 1,
  updatedAt: 1,
};
const names = ["Kopi Susu Esports", "Teh Manis Gaming", "Bajigur FC", "Wedang Jahe"];
const participants = names.map((name, index) => ({
  _id: `tp${index}`,
  displayName: hub === "solo" ? `Team ${index + 1}` : name,
  avatarUrl: logo,
  group: index < 2 ? "A" : "B",
  ...(index === 0 ? { qualifyingRank: 1 } : {}),
  ...(hub === "solo"
    ? {
        roster: [1, 2, 3, 4, 5].map((n) => ({
          playerId: `pl${index}${n}`,
          displayName: n === 1 && index === 0 ? "Nickname MLBB" : `Pemain ${index}${n}`,
          nickname: `Pemain ${index}${n}`,
          primaryRole: "Mid",
          secondaryRole: "Roam",
          rank: "Mythic",
          rankStars: 0,
          assignedRole: "Mid",
          fallbackUsed: false,
        })),
      }
    : {}),
}));
const done = status === "completed";
const bracket = {
  state: "published",
  room: { timezoneLabel: "WIB" },
  tournament: { _id: "t-hub", name: room.title, status, participantMode: "team", activeStageId: "st2" },
  stages: [
    { _id: "st1", order: 1, type: "round_robin", name: "Group Stage", status: "completed" },
    { _id: "st2", order: 2, type: "single_elimination", name: "Playoff", status: done ? "completed" : "active" },
  ],
  participants,
  matches: [
    { _id: "m1", stageId: "st1", matchKey: "g1", group: "A", round: 1, matchNumber: 1, participantAId: "tp0", participantBId: "tp1", scoreA: 2, scoreB: 1, winnerParticipantId: "tp0", status: "finished", bestOf: 3, scheduledAt: at(18, 19) },
    { _id: "m2", stageId: "st1", matchKey: "g2", group: "B", round: 1, matchNumber: 2, participantAId: "tp2", participantBId: "tp3", scoreA: 2, scoreB: 0, winnerParticipantId: "tp2", status: "finished", bestOf: 3, scheduledAt: at(18, 20) },
    { _id: "m3", stageId: "st2", matchKey: "f1", round: 1, matchNumber: 1, participantAId: "tp0", participantBId: "tp2", ...(done ? { scoreA: 3, scoreB: 2, winnerParticipantId: "tp0", status: "finished" } : { status: "scheduled" }), bestOf: 5, scheduledAt: at(19, 20) },
  ],
  standings: [
    { stageId: "st1", participantId: "tp0", displayName: participants[0].displayName, group: "A", rank: 1, played: 1, wins: 1, losses: 0, points: 3, scoreDiff: 1 },
    { stageId: "st1", participantId: "tp1", displayName: participants[1].displayName, group: "A", rank: 2, played: 1, wins: 0, losses: 1, points: 0, scoreDiff: -1 },
    { stageId: "st1", participantId: "tp2", displayName: participants[2].displayName, group: "B", rank: 1, played: 1, wins: 1, losses: 0, points: 3, scoreDiff: 2 },
    { stageId: "st1", participantId: "tp3", displayName: participants[3].displayName, group: "B", rank: 2, played: 1, wins: 0, losses: 1, points: 0, scoreDiff: -2 },
  ],
};
const squadRow = {
  _id: "sq0",
  name: names[0],
  status: "approved",
  consentModel: "invitation",
  readiness: { accepted: 6, pending: 0, rejected: 0, expired: 0, total: 6, ready: true },
  invitations: [],
  logoUrl: logo,
  logoStorageId: "x",
  captain: member("Kapten"),
  players: ["Kapten", "A1", "A2", "A3", "A4"].map(member),
  substitutes: [member("A5")],
  disputedCount: 0,
  isCaptain: false,
};

function applyFixtures() {
  fixtures["rooms:getRoomByCode"] = room;
  fixtures["players:getValidPlayerCountByRoom"] = 0;
  fixtures["players:listPlayersByRoom"] = [];
  fixtures["brackets:getBracketBoard"] = { bracket: null, matches: [], standings: [] };
  fixtures["roomTournamentSummary:getForRoom"] = {
    tournamentId: "t-hub",
    tournamentName: room.title,
    tournamentStatus: status,
    participantMode: "team",
    registrationPolicy: squadEvent ? "squad_v1" : "solo_v2",
    squadCapacity: 8,
    approvedSquads: 4,
    registrationStatus: hub === "invite" ? "open" : "closed",
    registrationDeadline: room.registrationDeadlineAt,
    teamGenerationExpectation: squadEvent ? "not_required" : "after_registration_closes",
  };
  fixtures["tournaments:getPublishedBracketForRoom"] =
    hub === "invite" ? { state: "unpublished" } : bracket;
  fixtures["memberEventHub:getForRoom"] = {
    tournamentId: "t-hub",
    published: hub !== "invite",
    myParticipantId: hub === "invite" ? null : "tp0",
    championParticipantId: done ? "tp0" : null,
    squadRosters:
      squadEvent && hub !== "invite"
        ? names.map((name, index) => ({
            participantId: `tp${index}`,
            name,
            logoUrl: logo,
            picName: `PIC ${index + 1}`,
            players: [1, 2, 3, 4, 5].map((n) => `Pemain ${index}${n}`),
            substitutes: index % 2 ? [] : [`Cadangan ${index}`],
          }))
        : [],
  };
  fixtures["tournamentSquads:getMine"] = {
    eligible: true,
    myProfileId: "A1",
    rules: { activePlayers: 5, maxSubstitutes: 2 },
    capacity: 8,
    approvedCount: 4,
    canEdit: hub === "invite",
    invitations:
      hub === "invite"
        ? [
            {
              squadId: "sq9",
              squadName: "Bajigur FC",
              logoUrl: logo,
              captainName: "PIC Bajigur",
              eventName: room.title,
              matchAt: room.matchAt,
              role: "substitute",
              status: "pending",
              expiresAt: Date.UTC(2027, 0, 17, 10),
            },
          ]
        : [],
    squad: hub === "invite" ? null : squadRow,
  };
  fixtures["tournamentParticipation:getMyTournamentParticipation"] = {
    isLoggedIn: true,
    memberProfile: { whatsappName: "x", ingameNickname: "Nickname MLBB", mainRole: "Mid", currentRank: "Mythic" },
    participant: { isValid: true },
    preferredTeammates: [],
    assignedTeam: "Team 1",
    team: {
      tournamentId: "t-hub",
      roomId: room._id,
      teamId: "tp0",
      teamName: "Team 1",
      rosterCount: 5,
      teamSize: 5,
      rosterReady: true,
      roster: [{ displayName: "Nickname MLBB", isCurrentMember: true, isCaptain: true, assignedRole: "Mid" }],
    },
    tournamentMode: "team",
    participationMode: "solo",
    status: "assigned",
    registrationPolicy: "solo_v2",
    rosterStatus: "locked",
    canEdit: false,
    canLeave: false,
  };
}

function EventHubScreen() {
  // Applied at render so this screen's scenario wins over shared room fixtures.
  applyFixtures();
  return createElement(RoomRegistrationPage, { roomCode: room.roomCode });
}

export const screens: Screen[] = [
  {
    path: "/event-hub",
    component: EventHubScreen,
    states: ["verified"],
    label: "Member Event Hub (?hub=ongoing|completed|invite|solo)",
  },
];
