export const CRITICAL_CONVEX_MODULES = new Set([
  "profiles",
  "publicReviews",
  "landingAssets",
  "community",
  "playerHistory",
  "players",
  "memberLink",
  "tournaments",
]);

export const LANDING_ASSET_MIGRATED_FILES = [
  "src/components/admin/AdminNav.tsx",
  "src/features/admin/shared/shell/AdminShell.tsx",
  "src/features/admin/shared/shell/AdminHeader.tsx",
  "src/features/admin/shared/shell/AdminSidebar.tsx",
  "src/features/admin/shared/shell/AdminSearch.tsx",
  "src/features/admin/shared/shell/AdminNotifications.tsx",
  "src/features/admin/landing/LandingContentAdminSection.tsx",
  "src/features/admin/review-approval/useReviewApproval.ts",
  "src/features/admin/review-approval/ReviewApprovalPanel.tsx",
  "src/features/admin/review-approval/types.ts",
  "src/features/admin/landing/model.ts",
  "src/features/admin/landing/components/AssetFields.tsx",
  "src/features/admin/landing/components/LandingAssetEditor.tsx",
  "src/features/admin/landing/components/LandingAssetsPanel.tsx",
  "src/features/admin/landing/components/UpcomingEventAdminSection.tsx",
  "src/features/admin/landing/components/UpcomingEventSlideEditor.tsx",
  "src/features/landing/LandingPage.tsx",
  "src/features/upcoming-events/UpcomingEventPage.tsx",
];

export function collectCriticalAnyApiReferences(source) {
  return collectAnyApiReferences(source).filter((reference) =>
    CRITICAL_CONVEX_MODULES.has(reference.split(".")[0]),
  );
}

export function collectAnyApiReferences(source) {
  return [...source.matchAll(/\banyApi\.([A-Za-z_$][\w$]*)\.([A-Za-z_$][\w$]*)/g)].map(
    (match) => `${match[1]}.${match[2]}`,
  );
}

export function collectLandingAssetAnyApiReferences(source) {
  return [...source.matchAll(/\banyApi\.(landingAssets)\.([A-Za-z_$][\w$]*)/g)].map(
    (match) => `${match[1]}.${match[2]}`,
  );
}

export function collectLandingAssetGeneratedApiReferences(source) {
  return [...source.matchAll(/\bapi\.(landingAssets)\.([A-Za-z_$][\w$]*)/g)].map(
    (match) => `${match[1]}.${match[2]}`,
  );
}

export function collectLandingAssetUnsafeCasts(source) {
  return [...source.matchAll(/\bas any\b|\bunknown as\b/g)].map((match) => match[0]);
}

export function findMissingLandingAssetGeneratedReferences(references, exports) {
  return [...new Set(references)].filter((reference) => !exports.has(reference.split(".")[1]));
}

export function collectExportedFunctions(source) {
  return new Set(
    [...source.matchAll(/export\s+const\s+([A-Za-z_$][\w$]*)\s*=/g)].map((match) => match[1]),
  );
}

export function findMissingReferences(references, exportsByModule) {
  return [...new Set(references)].filter((reference) => {
    const [moduleName, functionName] = reference.split(".");
    return !exportsByModule.get(moduleName)?.has(functionName);
  });
}
