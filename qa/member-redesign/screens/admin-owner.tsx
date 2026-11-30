import { AdminManagementPage } from "@/features/admin/admin-management/AdminManagementPage";
import { CommunityAnalytics } from "@/features/admin/analytics/CommunityAnalytics";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["distributionSnapshots:listAdmin"] = [
  {
    _id: "d1",
    name: "Community Census contoh November 2026",
    status: "draft",
    sourceVersion: "v1",
    totalMembers: 120,
    totalCities: 30,
    totalProvinces: 12,
    uploadedAt: Date.UTC(2026, 10, 1),
    uploadedBy: "Admin contoh",
  },
];

const frame = (child: React.ReactNode) => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
    {child}
  </main>
);

export const screens: Screen[] = [
  { path: "/admin-admins", component: () => frame(<AdminManagementPage />), bare: true },
  { path: "/admin-analytics", component: () => frame(<CommunityAnalytics />), bare: true },
];
