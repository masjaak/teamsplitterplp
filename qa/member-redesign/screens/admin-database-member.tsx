import { AdminShell } from "@/components/admin/AdminNav";
import { DatabaseMemberPanel } from "@/features/admin/member-database/DatabaseMemberPanel";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["auth:getCurrentAdminAccess"] ??= { role: "superadmin", status: "active", permissions: [] };
fixtures["memberDatabase:getMemberDatabaseStats"] = {
  total: 3,
  unclaimed: 1,
  claimed: 1,
  duplicate: 0,
  duplicateRows: 0,
  duplicateStatusRows: 0,
  needsReview: 1,
  inactive: 0,
  totalImports: 1,
  pendingClaims: 0,
};
fixtures["memberDatabase:listMemberImports"] = [{ _id: "imp-1", fileName: "contoh.csv" }];
const row = (index: number, status: string, overrides: Record<string, unknown> = {}) => ({
  _id: `fixture-row-${index}`,
  rowNumber: index,
  displayName: `Member contoh ${index} (fixture)`,
  plpUsername: null,
  mlbbNickname: `nick${index}`,
  mlbbId: `1234567${index}`,
  role: "Mid",
  mainHero: "Hero contoh",
  ageRange: "20-25",
  rank: null,
  city: "Bandung",
  province: "Jawa Barat",
  email: `member${index}@example.test`,
  phone: index === 1 ? "6281200000000" : null,
  status,
  duplicateKey: null,
  createdAt: 1,
  updatedAt: 1,
  ...overrides,
});
fixtures["memberDatabase:listMemberDatabaseRows"] = [
  row(1, "unclaimed"),
  row(2, "claimed"),
  row(3, "needs_review"),
];

function DatabaseMember() {
  return (
    <AdminShell currentPath="/admin/database-member">
      <DatabaseMemberPanel />
    </AdminShell>
  );
}

export const screens: Screen[] = [
  {
    path: "/admin-database-member",
    component: DatabaseMember,
    states: ["verified", "loading"],
    bare: true,
  },
];
