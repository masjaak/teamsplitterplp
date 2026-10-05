// /admin/announcements — Push notification broadcast panel.
//
// Admin composes a notif (title + body + optional link), tests with a
// "send to me only" first, then broadcasts to registered members. Web
// push delivery still fans out only to devices that have opted in.

import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AnnouncementsPanel } from "@/features/admin/announcements/AnnouncementsPanel";

export const Route = createFileRoute("/admin_/announcements")({
  head: () => ({ meta: [{ title: "Announcements — Admin" }] }),
  component: AdminAnnouncementsRoute,
});

function AdminAnnouncementsRoute() {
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
    return <AdminLoginGate pageTitle="Announcements" onUnlock={() => setUnlocked(true)} />;
  return (
    <AdminShell currentPath="/admin/announcements">
      <AnnouncementsPanel />
    </AdminShell>
  );
}
