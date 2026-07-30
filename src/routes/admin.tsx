import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminDashboardWidgets } from "@/components/admin/AdminDashboardWidgets";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { getAdminToken } from "@/lib/admin-auth";
import { ArrowRight, CalendarDays, CircleAlert, DoorOpen, Trophy, Users } from "lucide-react";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Pak Login Pak" },
      { name: "description", content: "Ringkasan operasional admin Pak Login Pak." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminDashboardRoute,
});

function AdminDashboardRoute() {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  if (!adminToken) {
    return <AdminLoginGate pageTitle="Dashboard" onUnlock={() => setAdminToken(getAdminToken())} />;
  }
  return <DashboardContent adminToken={adminToken} />;
}

function DashboardContent({ adminToken }: { adminToken: string }) {
  const summary = useQuery(anyApi.tournaments.dashboardSummary, { adminToken }) as
    | {
        activeRooms: number;
        registrationOpen: number;
        upcomingTournaments: number;
        participantCount: number;
        needsAttention: number;
      }
    | undefined;
  const cards = [
    { label: "Active Rooms", value: summary?.activeRooms, icon: DoorOpen },
    { label: "Registration Open", value: summary?.registrationOpen, icon: CalendarDays },
    { label: "Upcoming Tournaments", value: summary?.upcomingTournaments, icon: Trophy },
    { label: "Tournament Participants", value: summary?.participantCount, icon: Users },
    { label: "Needs Attention", value: summary?.needsAttention, icon: CircleAlert },
  ];

  return (
    <AdminShell currentPath="/admin">
      <div className="space-y-6">
        <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-5 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <p className="eyebrow">Kompetisi</p>
            <h2 className="mt-1 text-xl font-bold">Tournament Management</h2>
            <p className="mt-1 text-sm text-[var(--ink-muted)]">
              Participant, format bertahap, standings, bracket, dan match kini dikelola terpisah.
            </p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="/admin/tournaments">
              Kelola Tournament <ArrowRight />
            </Link>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {cards.map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
            >
              <Icon className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              <p className="mt-3 text-2xl font-bold">{value ?? "—"}</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{label}</p>
            </div>
          ))}
        </div>

        <RouteErrorBoundary label="Ringkasan admin">
          <AdminDashboardWidgets />
        </RouteErrorBoundary>
      </div>
    </AdminShell>
  );
}
