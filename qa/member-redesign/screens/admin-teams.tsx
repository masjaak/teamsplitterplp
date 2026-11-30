import { TeamManagement } from "@/features/admin/teams/TeamManagementSection";
import "@/features/admin/shared/shell/adminDesign.css";
import { BRANDED_TEAMS } from "@/lib/branded-teams";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["teams:getTeamCatalogSettings"] = {
  disabledCodes: [BRANDED_TEAMS[1].code],
  catalog: BRANDED_TEAMS.slice(0, 4).map((team, index) => ({ ...team, active: index !== 1 })),
};

function Teams() {
  return (
    <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
      <TeamManagement />
    </main>
  );
}

export const screens: Screen[] = [
  { path: "/admin-teams", component: Teams, states: ["verified", "loading", "error"], bare: true },
];
