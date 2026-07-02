import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/admin_/analytics")({
  head: () => ({ meta: [{ title: "Analytics — Admin" }] }),
  component: () => <Navigate to="/admin/distribution" replace />,
});
