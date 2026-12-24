import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { MobileShell } from "../MobileShell";
import { PlpLoadingScreen } from "../PlpLoadingScreen";
import { RouteErrorBoundary } from "../RouteErrorBoundary";
import {
  canAccessMemberFeature,
  getEffectiveAccessTier,
  getCanonicalMemberStatus,
} from "@/lib/member-status";
import { resolveMemberTab } from "@/lib/member-shell";
import {
  resolveCompleteProfileRouteAccess,
  resolveMemberExperience,
} from "@/lib/member-experience";
import { resolvePendingReviewAccess } from "@/lib/pending-review-access";
import {
  buildOnboardingPath,
  captureRedirectTarget,
  DEFAULT_AUTHENTICATED_APP_ROUTE,
  isAdminPath,
  isAuthCallbackPath,
  isAuthPath,
} from "@/lib/auth-view";
import {
  InternalNavigationErrorScreen,
  MemberVerificationStateScreen,
} from "./MemberAccessScreens";

export function SignedInWithProfileGate() {
  const { user, isLoaded: userLoaded } = useUser();
  const router = useRouter();
  const attemptedDestination = useRef<string | null>(null);
  const registeringHere = useRef(false);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const [retryCycle, setRetryCycle] = useState(0);
  const upsertSignedUserSeen = useMutation(anyApi.signedUsers.upsertCurrentUserSeen);
  const pathname = router.state.location.pathname;
  const onCompleteProfilePath = pathname === "/complete-profile";
  const onAuthCallbackPath = isAuthCallbackPath(pathname);
  // Admin paths run their own AdminLoginGate; they must not be
  // diverted to /complete-profile when a Clerk user happens to
  // visit /admin without first filling out a member profile.
  // See `isAdminPath` in `lib/auth-view.ts` for the strict prefix.
  const onAdminPath = isAdminPath(pathname);
  const userId = user?.id;
  const displayName = user?.fullName ?? user?.firstName ?? user?.username ?? undefined;
  const username = user?.username ?? undefined;
  const email = user?.primaryEmailAddress?.emailAddress ?? undefined;
  const imageUrl = user?.imageUrl ?? undefined;

  useEffect(() => {
    if (!userLoaded || !userId || onAuthCallbackPath || onAdminPath) return;
    void upsertSignedUserSeen({
      displayName,
      username,
      email,
      imageUrl,
    }).catch(() => {});
  }, [
    onAdminPath,
    onAuthCallbackPath,
    upsertSignedUserSeen,
    userId,
    userLoaded,
    displayName,
    username,
    email,
    imageUrl,
  ]);

  // Convex query — pass clerkUserId, returns null if no profile yet.
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    userLoaded && user && !onAuthCallbackPath && !onAdminPath ? { clerkUserId: user.id } : "skip",
  ) as
    | {
        _id: string;
        clerkUserId: string;
        whatsappName: string;
        ingameNickname: string;
        registrationMode: string;
        memberStatus?: string | null;
        mainRole?: string | null;
        currentRank?: string | null;
        mobileLegendId?: string | null;
        participationStatus?: string | null;
        moderationStatus?: string | null;
        needsReviewReason?: string | null;
        rejectedReason?: string | null;
        bannedReason?: string | null;
        province?: string | null;
        cityOrRegency?: string | null;
      }
    | null
    | undefined;

  // Deterministic member-experience resolution (see member-experience.ts).
  // Convex `useQuery` here throws on a server/query error, so an errored read
  // can never surface as `null` and is held by the RouteErrorBoundary wrapped
  // around this gate below — a transient profile failure is NEVER treated as
  // "registration required". Only a CONFIRMED backend `null` profile
  // (`resolution.absent`) resolves to the create/registration form.
  const resolution =
    profile === undefined
      ? ({ state: "loading" } as const)
      : profile === null
        ? ({ state: "absent" } as const)
        : ({ state: "present", profile } as const);
  const experience = resolveMemberExperience({
    authenticated: true,
    resolution,
  });

  // `/complete-profile` hardening: a member who already holds a canonical
  // pending/verified/blocked state must never be handed a (re-)registration
  // form. Only genuinely-incomplete members may use the route. A member admitted on this visit
  // stays after submitting (their status flips to pending): the page owns the success screen and
  // the navigation that follows it.
  const registrationAccess = resolveCompleteProfileRouteAccess(experience);
  if (onCompleteProfilePath && registrationAccess === "allowed") registeringHere.current = true;
  const mustRedirectRegistrationRoute =
    onCompleteProfilePath && registrationAccess === "redirect" && !registeringHere.current;

  const canonicalDestinationForRegistered =
    experience === "pending_review"
      ? "/home"
      : experience === "blocked"
        ? "/profile"
        : DEFAULT_AUTHENTICATED_APP_ROUTE;

  const pendingReviewOnUnsafePath =
    profile !== null &&
    profile !== undefined &&
    (profile.memberStatus === "pending_review" || profile.memberStatus === "needs_review") &&
    !resolvePendingReviewAccess(pathname).allowed;

  const internalDestination =
    experience === "registration" && !onCompleteProfilePath && !onAdminPath
      ? buildOnboardingPath(
          typeof window === "undefined"
            ? null
            : captureRedirectTarget(pathname, window.location.search),
        )
      : mustRedirectRegistrationRoute
        ? canonicalDestinationForRegistered
        : pendingReviewOnUnsafePath
          ? "/home"
          : profile !== null && profile !== undefined && isAuthPath(pathname)
            ? DEFAULT_AUTHENTICATED_APP_ROUTE
            : null;

  useEffect(() => {
    if (!internalDestination || attemptedDestination.current === internalDestination) return;
    attemptedDestination.current = internalDestination;
    void router
      .navigate({ href: internalDestination, replace: true })
      .catch(() => setNavigationFailed(true));
  }, [internalDestination, retryCycle, router]);

  if (onAuthCallbackPath) {
    return (
      <RouteErrorBoundary key={pathname}>
        <Outlet />
      </RouteErrorBoundary>
    );
  }

  if (onAdminPath) {
    return (
      <RouteErrorBoundary key={pathname}>
        <Outlet />
      </RouteErrorBoundary>
    );
  }

  if (navigationFailed) {
    return (
      <InternalNavigationErrorScreen
        onRetry={() => {
          attemptedDestination.current = null;
          setNavigationFailed(false);
          setRetryCycle((cycle) => cycle + 1);
        }}
      />
    );
  }

  if (internalDestination) {
    return <PlpLoadingScreen message="Mengarahkan..." />;
  }

  // Loading state — Clerk user still resolving OR profile query still
  // in flight.
  if (!userLoaded || profile === undefined) {
    return <PlpLoadingScreen message="Loading profil lu Pak..." />;
  }

  // Profile not yet created — route to onboarding once.
  if (profile === null && !onCompleteProfilePath && !onAdminPath) {
    return <PlpLoadingScreen message="Mengarahkan ke onboarding..." />;
  }

  // Signed-in members must never sit on the auth pages (/sign-up,
  // /sign-in). Profile-null was already bounced to onboarding above;
  // a complete profile goes home through the same guarded router effect.
  if (profile !== null && isAuthPath(pathname)) {
    return <PlpLoadingScreen message="Mengarahkan..." />;
  }

  const allowedForUnverified =
    onCompleteProfilePath || pathname === "/profile" || pathname.startsWith("/profile/");
  const isPendingReview =
    profile?.memberStatus === "pending_review" || profile?.memberStatus === "needs_review";
  if (
    profile !== null &&
    !isPendingReview &&
    !canAccessMemberFeature(profile) &&
    !allowedForUnverified
  ) {
    return (
      <MemberVerificationStateScreen status={getCanonicalMemberStatus(profile)} profile={profile} />
    );
  }

  // Member routes get the PWA shell (5-tab bottom nav). Admin routes
  // stay desktop-only — bracket editor etc. need wider screens.
  const showMobileShell = resolveMemberTab(pathname) !== null;

  return (
    <>
      {showMobileShell ? (
        <MobileShell pendingReview={getEffectiveAccessTier(profile) === "pending_review"}>
          {/* Boundary INSIDE the shell — a page render error (e.g. a
              Convex fn not yet deployed to this env) shows a graceful
              fallback while the bottom nav stays alive, so the user
              can tap to a working tab instead of the whole app dying. */}
          <RouteErrorBoundary key={pathname}>
            <Outlet />
          </RouteErrorBoundary>
        </MobileShell>
      ) : (
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      )}
    </>
  );
}
