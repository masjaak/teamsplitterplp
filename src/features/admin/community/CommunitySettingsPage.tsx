import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminSessionCheckingState, useAdminRouteUnlockState } from "@/features/admin/shared/AdminRouteAuth";
import { CommunityForm } from "./CommunityForm";
import { CommunitySettingsAccessGate } from "./CommunitySettingsAccessGate";

export function CommunitySettingsPage() {
  const { unlocked, unlock } = useAdminRouteUnlockState();
  if (unlocked === null) return <AdminSessionCheckingState pageTitle="Community Settings" />;
  if (!unlocked) return <AdminLoginGate pageTitle="Community Settings" onUnlock={unlock} />;
  return (
    <AdminShell currentPath="/admin/community-settings">
      <CommunitySettingsAccessGate><CommunityForm /></CommunitySettingsAccessGate>
    </AdminShell>
  );
}
