import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { getAdminToken } from "@/lib/admin-auth";
import { LandingContentRoutePanel } from "@/features/admin/landing/LandingContentRoutePanel";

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
  return <LandingContentRoutePanel view="review-approval" currentPath="/admin/review-approval" />;
}
