import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminFeatureRouteShell } from "@/features/admin/shared/shell/AdminFeatureRouteShell";
import { ReviewApprovalPage } from "@/features/admin/review-approval/ReviewApprovalPage";

export const Route = createFileRoute("/admin_/review-approval")({
  head: () => ({ meta: [{ title: "Review Approval — Admin" }] }),
  component: AdminReviewApprovalRoute,
});

function AdminReviewApprovalRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked)
    return <AdminLoginGate pageTitle="Review Approval" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminFeatureRouteShell
      currentPath="/admin/review-approval"
      title="Review Approval"
      subtitle="Moderasi review user sebelum tampil di landing page."
    >
      <ReviewApprovalPage />
    </AdminFeatureRouteShell>
  );
}
