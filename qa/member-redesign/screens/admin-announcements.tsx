import { AnnouncementsPanel } from "@/features/admin/announcements/AnnouncementsPanel";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["push:getAnnouncementAudienceStats"] = {
  totalProfiles: 8,
  targetMembers: 8,
  inboxEligibleProfiles: 8,
  activePushDevices: 3,
  pushActiveMembers: 3,
  inactivePushDevices: 0,
  vapidMismatchDevices: 0,
  expiredEndpoints: 0,
};
fixtures["push:listAnnouncementHistory"] = [];

function Announcements() {
  return (
    <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
      <AnnouncementsPanel />
    </main>
  );
}

export const screens: Screen[] = [
  {
    path: "/admin-announcements",
    component: Announcements,
    states: ["verified", "loading", "error"],
    bare: true,
  },
];
