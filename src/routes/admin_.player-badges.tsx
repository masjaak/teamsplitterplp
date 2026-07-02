import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/player-badges")({
  head: () => ({ meta: [{ title: "Player Badges — Admin" }] }),
  component: () => <Navigate to="/admin/badges" replace />,
});
