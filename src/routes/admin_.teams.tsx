import { createFileRoute } from "@tanstack/react-router";
import { TeamManagementAdminPage } from "@/features/admin/teams/TeamManagementAdminPage";

export const Route = createFileRoute("/admin_/teams")({
  head: () => ({ meta: [{ title: "Team Management — Admin" }] }),
  component: TeamManagementAdminPage,
});
