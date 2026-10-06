import { readFileSync } from "node:fs";

// Explicit canonical owners keep the API/privacy/source regressions authoritative
// when workflow implementations move out of the route.
export const databaseMemberFeatureFiles = [
  "DatabaseMemberPanel.tsx", "MemberDatabaseBoundary.tsx", "model.ts", "types.ts",
  "components/ImportControls.tsx", "components/MemberDatabasePresentation.tsx",
  "components/MemberDatabaseTable.tsx", "components/MemberDrawers.tsx",
  "components/MemberClaimsSection.tsx", "components/ImportHistoryTab.tsx",
  "components/DuplicateResolverTab.tsx", "components/AuditLogTab.tsx",
].map((file) => `src/features/admin/member-database/${file}`);

export const databaseMemberRouteSource = readFileSync("src/routes/admin_.database-member.tsx", "utf8");
export const databaseMemberImplementationSource = [databaseMemberRouteSource,
  ...databaseMemberFeatureFiles.map((path) => readFileSync(path, "utf8")),
].join("\n");
