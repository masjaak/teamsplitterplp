import { createFileRoute } from "@tanstack/react-router";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import {
  AdminSessionCheckingState,
  useAdminRouteUnlockState,
} from "@/features/admin/shared/AdminRouteAuth";
import { HermesOpsContent } from "@/features/admin/hermes/HermesOpsPage";

export const Route = createFileRoute("/admin_/hermes")({
  head: () => ({
    meta: [
      { title: "Hermes Ops — Admin" },
      { name: "description", content: "Runtime health dan feature controls Hermes." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminHermesRoute,
});

function AdminHermesRoute() {
  const { unlocked, unlock } = useAdminRouteUnlockState();
  if (unlocked === null) return <AdminSessionCheckingState pageTitle="Hermes Ops" />;
  if (!unlocked) return <AdminLoginGate pageTitle="Hermes Ops" onUnlock={unlock} />;
  return (
    <AdminShell currentPath="/admin/hermes">
      <RouteErrorBoundary label="Hermes Ops">
        <HermesOpsContent />
      </RouteErrorBoundary>
    </AdminShell>
  );
}
