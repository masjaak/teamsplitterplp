import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/bracket-match")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: () => <Navigate to="/admin" replace />,
});
