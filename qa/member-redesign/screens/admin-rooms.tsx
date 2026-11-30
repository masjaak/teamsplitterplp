import { RoomManagementPage } from "@/features/admin/tournaments/RoomManagementPage";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

// Linked by exact ID to tournaments:list in admin-tournaments.tsx. Synthetic only.
fixtures["rooms:listRoomsWithCounts"] = [
  {
    _id: "r-fixture-a",
    roomCode: "FXA1",
    title: "Room contoh A",
    status: "Open",
    matchTime: "20:00",
    registrationDeadline: "2026-12-05",
    maxPlayers: 40,
    closedMessage: "Pendaftaran ditutup",
    createdAt: 1,
    updatedAt: 1,
    timezoneLabel: "WIB",
    validPlayerCount: 12,
  },
];
fixtures["players:listPlayersByRoom"] ??= [];

function Rooms() {
  return <RoomManagementPage fromLegacy={false} onSelectRoom={() => {}} />;
}

export const screens: Screen[] = [
  { path: "/admin-rooms", component: Rooms, states: ["verified", "loading"], bare: true },
];
