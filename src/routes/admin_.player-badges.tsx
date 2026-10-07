import { createFileRoute } from "@tanstack/react-router";
import { PlayerBadgesAdminPage } from "@/features/admin/player-badges/PlayerBadgesAdminPage";

export const Route = createFileRoute("/admin_/player-badges")({
  head: () => ({ meta: [{ title: "Player Badges — Admin" }] }),
  component: PlayerBadgesAdminPage,
});
