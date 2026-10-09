import { DEFAULT_AUTHENTICATED_APP_ROUTE, resolveAuthenticatedAppRedirect } from "@/lib/auth-view";

export function normalizeClaimReason(
  reason: string,
): "email" | "mlbbId" | "username" | "nickname" | "manual" {
  if (reason === "email" || reason === "mlbbId" || reason === "username" || reason === "nickname")
    return reason;
  return "manual";
}

export function getSafeRedirectTo() {
  if (typeof window === "undefined") return DEFAULT_AUTHENTICATED_APP_ROUTE;
  return resolveAuthenticatedAppRedirect(
    new URLSearchParams(window.location.search).get("redirectTo"),
  );
}
