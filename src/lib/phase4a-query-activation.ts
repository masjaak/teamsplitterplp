type AdminQueryInput = { adminToken: string | null; active: boolean };

export function adminDashboardStatsArgs({ adminToken, active }: AdminQueryInput) {
  return adminToken && active ? { adminToken } : ("skip" as const);
}

export function adminLandingHealthArgs({
  adminToken,
  currentPath,
}: {
  adminToken: string | null;
  currentPath: string;
}) {
  return adminToken && currentPath === "/admin/landing-assets"
    ? { adminToken }
    : ("skip" as const);
}

/**
 * Snapshot loading state:
 * - undefined: snapshot query still loading, do not start a second subscription
 * - object: snapshot is authoritative, member database scan stays off
 * - null: no snapshot exists, enable the explicit safe fallback
 */
export function landingDistributionArgs(activeSnapshot: unknown) {
  return activeSnapshot === null ? {} : ("skip" as const);
}
