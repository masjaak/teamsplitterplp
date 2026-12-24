import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/merch_/order-success/")({
  component: () => <Navigate to="/merch" replace />,
});
