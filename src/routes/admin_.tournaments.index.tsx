import { createFileRoute } from "@tanstack/react-router";
import { TournamentListPage } from "@/features/admin/tournaments/TournamentListPage";

export const Route = createFileRoute("/admin_/tournaments/")({
  component: TournamentListPage,
});
