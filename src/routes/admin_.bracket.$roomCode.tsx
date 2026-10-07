import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { getAdminToken } from "@/lib/admin-auth";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { BracketRoomShell } from "@/features/admin/bracket/BracketRoomShell";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";

export const Route = createFileRoute("/admin_/bracket/$roomCode")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketRoute,
});

function AdminBracketRoute() {
  const { roomCode } = Route.useParams();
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
    return <AdminLoginGate pageTitle="Bracket Match" onUnlock={() => setUnlocked(true)} />;
  return (
    <RouteErrorBoundary>
      <AdminCapabilityGate capability="bracket_match"><BracketRoomShell roomCode={roomCode} /></AdminCapabilityGate>
    </RouteErrorBoundary>
  );
}
