import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminInboxContent } from "@/features/admin/inbox/AdminInboxContent";

export const Route = createFileRoute("/admin_/inbox")({
  head: () => ({
    meta: [{ title: "Inbox Admin — Pak Login Pak" }, { name: "robots", content: "noindex" }],
  }),
  component: AdminInboxRoute,
});

function AdminInboxRoute() {
  const [authed, setAuthed] = useState(false);
  useEffect(() => setAuthed(getAdminToken() !== null), []);

  if (!authed) {
    return <AdminLoginGate pageTitle="Inbox Admin" onUnlock={() => setAuthed(true)} />;
  }

  return (
    <AdminShell currentPath="/admin/inbox">
      <RouteErrorBoundary label="Inbox Admin">
        <AdminInboxContent />
      </RouteErrorBoundary>
    </AdminShell>
  );
}
