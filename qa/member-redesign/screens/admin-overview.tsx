// Admin Overview (V01.1 m0NmRR/g8sm1/D6n2if) with synthetic fixtures — harness only, not authenticated E2E.
// ?hermes=0 renders an admin without hermes_ops (no Hermes row/status/button).
import { fixtures } from "../fixtures/convex-react";
import { DashboardPage } from "@/features/admin/dashboard/DashboardPage";
import type { Screen } from "../main";

// ?empty=1 sets every counted row to 0 (combine with ?hermes=0 for the empty state).
const params = new URLSearchParams(location.search);
const hermes = params.get("hermes") !== "0";
const empty = params.get("empty") === "1";
fixtures["auth:getCurrentAdminAccess"] = {
  role: "admin",
  status: "active",
  permissions: ["dashboard", "review_approval", ...(hermes ? ["hermes_ops"] : [])],
};
fixtures["tournaments:dashboardSummary"] = {
  activeRooms: 3,
  registrationOpen: 1,
  upcomingTournaments: 2,
  participantCount: 40,
  needsAttention: empty ? 0 : 1,
};
fixtures["communityStats:getAdminDashboardStats"] = {
  members: { total: 120, newLast30d: 9, newLast24h: 1, activeLast24h: 14 },
  rooms: { total: 6, open: 1, closed: 2, archived: 3 },
  brackets: { total: 2, draft: 1, active: 1, finished: 0 },
  todayRsvp: { yes: 4, maybe: 2, no: 1, total: 7 },
  pushSubscribers: 30,
  reviews: { pending: empty ? 0 : 5, approvedVisible: 12, latestPending: [] },
  landingAssets: { totalSlots: 7, activeSlots: 6, emptySlots: 1, emptyRequiredSlots: 0 },
  activeRoom: null,
  lastAnnouncement: null,
};

const Overview = () => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] px-4 py-6 text-[var(--ink)] sm:px-6 lg:px-8">
    <DashboardPage adminToken="fixture-admin-token" />
  </main>
);

export const screens: Screen[] = [
  { path: "/admin-overview", component: Overview, states: ["verified"], label: "admin overview", bare: true },
];
