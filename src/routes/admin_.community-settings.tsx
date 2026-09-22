import { createFileRoute } from "@tanstack/react-router";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import {
  AdminSessionCheckingState,
  CommunitySettingsAccessGate,
  CommunityForm,
  useAdminRouteUnlockState,
} from "./admin_.community";

export const Route = createFileRoute("/admin_/community-settings")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: AdminCommunitySettingsRoute,
});

function AdminCommunitySettingsRoute() {
  const { unlocked, unlock } = useAdminRouteUnlockState();

  if (unlocked === null) {
    return <AdminSessionCheckingState pageTitle="Community Settings" />;
  }

  if (!unlocked) {
    return <AdminLoginGate pageTitle="Community Settings" onUnlock={unlock} />;
  }

  return (
    <AdminShell currentPath="/admin/community-settings">
      <CommunitySettingsAccessGate>
        <CommunityForm />
      </CommunitySettingsAccessGate>
    </AdminShell>
  );
}
