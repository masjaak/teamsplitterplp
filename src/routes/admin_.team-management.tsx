import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/team-management")({
  head: () => ({ meta: [{ title: "Team Management — Admin" }] }),
  component: () => <Navigate to="/admin/teams" replace />,
});
