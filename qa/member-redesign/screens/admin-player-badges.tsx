import { PlayerBadgesAdminPage } from "@/features/admin/player-badges/PlayerBadgesAdminPage";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["auth:getCurrentAdminAccess"] ??= { role: "superadmin", status: "active", permissions: [] };
fixtures["player_badges:listPlayerBadges"] = [
  { _id: "b1", nicknameNorm: "playercontoha", displayName: "Player contoh A", label: "Champion contoh", tier: "champion", season: 3 },
  { _id: "b2", nicknameNorm: "playercontohb", label: "MVP contoh", tier: "mvp" },
];

export const screens: Screen[] = [
  { path: "/admin-player-badges", component: PlayerBadgesAdminPage, states: ["verified", "loading"], bare: true },
];
