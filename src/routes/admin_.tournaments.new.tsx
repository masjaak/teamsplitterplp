import { createFileRoute } from "@tanstack/react-router";
import { TournamentNewPage } from "@/features/admin/tournaments/TournamentNewPage";

export const Route = createFileRoute("/admin_/tournaments/new")({
  head: () => ({
    meta: [{ title: "Buat Tournament — Admin" }, { name: "robots", content: "noindex" }],
  }),
  component: TournamentNewPage,
});
