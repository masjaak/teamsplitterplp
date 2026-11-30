import { TournamentListPage } from "@/features/admin/tournaments/TournamentListPage";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["auth:getCurrentAdminAccess"] = {
  role: "superadmin",
  status: "active",
  permissions: ["tournament_management"],
};
fixtures["tournaments:list"] = [
  {
    _id: "t-fixture-a",
    roomId: "r-fixture-a",
    name: "Event contoh A (fixture)",
    participantMode: "team",
    formatPreset: "single_elimination",
    status: "registration_closed",
    registrationPolicy: "solo_v2",
    participantCount: 0,
    targetPlayers: 40,
    eligibleMainCount: 38,
    mainRegistrationCount: 41,
    waitlistCount: 3,
    rosterStatus: "review",
    updatedAt: Date.UTC(2026, 10, 28),
    room: {
      roomCode: "FXA1",
      title: "Room contoh A",
      status: "Open",
      matchAt: "2026-12-05T13:00:00.000Z",
      timezoneLabel: "WIB",
      isTestEvent: true,
    },
    registration: { state: "closed" },
  },
  {
    _id: "t-fixture-b",
    roomId: "r-fixture-b",
    name: "Event contoh B (fixture)",
    participantMode: "individual",
    formatPreset: "round_robin_to_single",
    status: "draft",
    participantCount: 0,
    updatedAt: Date.UTC(2026, 10, 29),
    room: { roomCode: "FXB2", title: "Room contoh B", status: "Open" },
    registration: { state: "closed" },
  },
];

export const screens: Screen[] = [
  {
    path: "/admin-tournaments",
    component: TournamentListPage,
    states: ["verified", "loading", "error"],
    bare: true,
  },
];
