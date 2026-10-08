import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminManagementPage } from "@/features/admin/admin-management/AdminManagementPage";

export const Route = createFileRoute("/admin_/admins")({
  head: () => ({ meta: [{ title: "Kelola Admin — Admin" }] }),
  component: AdminAccountsRoute,
});

function AdminAccountsRoute() {
  const [authed, setAuthed] = useState(false);
  useEffect(() => setAuthed(getAdminToken() !== null), []);

  if (!authed) {
    return <AdminLoginGate pageTitle="Kelola Admin" onUnlock={() => setAuthed(true)} />;
  }
  return (
    <AdminShell currentPath="/admin/admins">
      <AdminManagementPage />
    </AdminShell>
  );
}
