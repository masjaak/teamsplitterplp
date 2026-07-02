import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/community-settings")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: () => <Navigate to="/admin/community" replace />,
});
