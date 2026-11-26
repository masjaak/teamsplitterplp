import { isAppLaunchPath, isAuthCallbackPath, isAuthPath } from "./auth-view";
import {
  canAccessMemberFeature,
  getCanonicalMemberStatus,
  type MemberStatusProfile,
} from "./member-status";

export const PWA_LAUNCH_PATH = "/app-launch";
export const PWA_START_URL = `${PWA_LAUNCH_PATH}?source=pwa`;
const DEFAULT_LAUNCH_DESTINATION = "/home";

type StandaloneLaunchState = {
  pathname: string;
  isStandaloneDisplay: boolean;
  iosStandalone: boolean;
};

/** Existing installations may still launch the URL they were installed from. */
export function getStandaloneRootLaunchTarget({
  pathname,
  isStandaloneDisplay,
  iosStandalone,
}: StandaloneLaunchState): string | null {
  if (pathname !== "/") return null;
  return isStandaloneDisplay || iosStandalone ? PWA_START_URL : null;
}

export function readStandaloneRootLaunchTarget(pathname: string): string | null {
  if (typeof window === "undefined") return null;

  const iosNavigator = window.navigator as Navigator & { standalone?: boolean };
  return getStandaloneRootLaunchTarget({
    pathname,
    isStandaloneDisplay: window.matchMedia("(display-mode: standalone)").matches,
    iosStandalone: iosNavigator.standalone === true,
  });
}

export function sanitizeLaunchDestination(requested: string | undefined): string {
  if (!requested?.startsWith("/") || requested.startsWith("//") || requested.includes("\\")) {
    return DEFAULT_LAUNCH_DESTINATION;
  }

  try {
    const url = new URL(requested, "https://pakloginpak.web.id");
    if (url.origin !== "https://pakloginpak.web.id") return DEFAULT_LAUNCH_DESTINATION;
    if (
      isAppLaunchPath(url.pathname) ||
      isAuthPath(url.pathname) ||
      isAuthCallbackPath(url.pathname)
    ) {
      return DEFAULT_LAUNCH_DESTINATION;
    }
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_LAUNCH_DESTINATION;
  }
}

function buildSignedOutDestination(requested: string | undefined): string {
  const target = sanitizeLaunchDestination(requested);
  const encodedTarget = encodeURIComponent(target).replaceAll("%2F", "/");
  return `/sign-in?redirectTo=${encodedTarget}`;
}

export type AppLaunchDecision =
  | { status: "waiting_for_mount" }
  | { status: "waiting_for_auth" }
  | { status: "resolving_destination" }
  | { status: "redirecting"; to: string }
  | { status: "terminal_error" };

type AppLaunchDecisionInput = {
  clientMounted: boolean;
  clerkLoaded: boolean;
  signedIn: boolean | undefined;
  userLoaded: boolean;
  hasUser: boolean;
  profile: MemberStatusProfile | null | undefined;
  requestedDestination: string | undefined;
  timedOut: boolean;
  navigationFailed: boolean;
  profileLoadFailed?: boolean;
};

/** Pure launch transition table; the route owns only the navigation side effect. */
export function resolveAppLaunchDecision({
  clientMounted,
  clerkLoaded,
  signedIn,
  userLoaded,
  hasUser,
  profile,
  requestedDestination,
  timedOut,
  navigationFailed,
  profileLoadFailed = false,
}: AppLaunchDecisionInput): AppLaunchDecision {
  if (!clientMounted) return { status: "waiting_for_mount" };
  if (timedOut || navigationFailed || profileLoadFailed) return { status: "terminal_error" };
  if (!clerkLoaded || signedIn === undefined) return { status: "waiting_for_auth" };
  if (!signedIn) {
    return { status: "redirecting", to: buildSignedOutDestination(requestedDestination) };
  }
  if (!userLoaded || !hasUser) return { status: "waiting_for_auth" };
  if (profile === undefined) return { status: "resolving_destination" };
  if (profile === null) return { status: "redirecting", to: "/complete-profile" };
  if (canAccessMemberFeature(profile)) {
    return { status: "redirecting", to: sanitizeLaunchDestination(requestedDestination) };
  }
  return {
    status: "redirecting",
    to: getCanonicalMemberStatus(profile) === "needs_review" ? "/complete-profile" : "/profile",
  };
}

export function shouldAttemptLaunchRedirect(
  attemptedDestination: string | null,
  _nextDestination: string,
): boolean {
  return attemptedDestination === null;
}
