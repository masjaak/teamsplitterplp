import { TournamentDetailPage } from "@/features/admin/tournaments/TournamentDetailPage";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

// Synthetic workspace record (shape of tournaments:getAdmin). Harness only.
fixtures["tournaments:getAdmin"] = {
  tournament: {
    _id: "t-fixture-a",
    name: "Event contoh A (fixture)",
    participantMode: "team",
    teamSize: 5,
    formatPreset: "single_elimination",
    status: "registration_closed",
    revision: 1,
    registrationPolicy: "solo_v2",
    rosterStatus: "pending",
  },
  room: {
    _id: "r-fixture-a",
    roomCode: "FXA1",
    title: "Room contoh A",
    status: "Closed",
    maxPlayers: 10,
    registrationDeadline: "2026-12-01",
    matchTime: "20:00",
    timezoneLabel: "WIB",
    closedMessage: "Pendaftaran ditutup",
    createdAt: 1,
    updatedAt: 1,
  },
  participants: [],
  stages: [],
  matches: [],
  standings: [],
  activity: [],
  playerCandidates: Array.from({ length: 9 }, (_, index) => ({
    _id: `main-${index}`,
    name: `Member ${index + 1}`,
    nickname: `Member ${index + 1}`,
    mainRole: "Mid Laner",
    secondaryRole: "Roamer",
    rank: "Epic",
    status: "Ready",
    isValid: true,
    eligible: true,
    tournamentRegistrationState: "main",
  })),
  waitlistCandidates: [],
  teamCandidates: [],
  registration: { state: "closed" },
  startReadiness: {
    canStart: false,
    blockers: [],
    warnings: [],
    tournamentState: "registration_closed",
    firstStageState: "draft",
    participantCount: 0,
    matchCount: 0,
    playableMatchCount: 0,
    requiresConfirmation: false,
  },
};

function Workspace() {
  return <TournamentDetailPage tournamentId="t-fixture-a" tab="overview" />;
}

export const screens: Screen[] = [
  {
    path: "/admin-tournament-workspace",
    component: Workspace,
    states: ["verified", "loading"],
    bare: true,
  },
];
