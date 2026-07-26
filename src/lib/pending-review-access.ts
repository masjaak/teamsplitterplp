export type PendingReviewAccess = { allowed: true } | { allowed: false; redirectTo: "/home" };

const REVIEW_SAFE_PATHS = ["/home", "/inbox", "/profile", "/community-invite", "/complete-profile"];

export function resolvePendingReviewAccess(pathname: string): PendingReviewAccess {
  const allowed = REVIEW_SAFE_PATHS.some(
    (path) => pathname === path || pathname.startsWith(`${path}/`),
  );
  return allowed ? { allowed: true } : { allowed: false, redirectTo: "/home" };
}
