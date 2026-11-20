import { useMutation, useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { Outlet, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState } from "react";
import { MobileShell } from "../MobileShell";
import { PlpLoadingScreen } from "../PlpLoadingScreen";
import { GlobalPortalGate } from "../PortalGate";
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
  isSupabaseDevMemberSelfEnabled,
  readMyProfileFromSupabaseDev,
  type SupabaseMemberAuthEnv,
} from "@/lib/plp-supabase-member-self";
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
  const { getToken } = useAuth();
  const router = useRouter();
  const attemptedDestination = useRef<string | null>(null);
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
  const memberProfileEnv: SupabaseMemberAuthEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as
      string | undefined,
    VITE_PLP_SUPABASE_MEMBER_SELF: import.meta.env.VITE_PLP_SUPABASE_MEMBER_SELF as
      string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as
      string | undefined,
  };
  const useSupabaseMemberSelf = isSupabaseDevMemberSelfEnabled(memberProfileEnv);

  useEffect(() => {
    if (!userLoaded || !user || onAuthCallbackPath || onAdminPath) return;
    void upsertSignedUserSeen({
      displayName: user.fullName ?? user.firstName ?? user.username ?? undefined,
      username: user.username ?? undefined,
      email: user.primaryEmailAddress?.emailAddress ?? undefined,
      imageUrl: user.imageUrl ?? undefined,
      path: pathname,
    }).catch(() => {});
  }, [onAdminPath, onAuthCallbackPath, pathname, upsertSignedUserSeen, user, userLoaded]);

  // Supabase RLS derives ownership from the verified Clerk session JWT.
  const supabaseProfileQuery = useTanstackQuery({
    queryKey: ["plp_member_self_v1", user?.id],
    queryFn: () => readMyProfileFromSupabaseDev(memberProfileEnv, () => getToken()),
    enabled:
      useSupabaseMemberSelf && userLoaded && Boolean(user) && !onAuthCallbackPath && !onAdminPath,
    retry: false,
  });

  // Convex query — pass clerkUserId for compatibility, but never send it as an
  // ownership input on the Supabase path.
  const convexProfile = useConvexQuery(
    anyApi.profiles.getMyProfile,
    userLoaded && user && !onAuthCallbackPath && !onAdminPath && !useSupabaseMemberSelf
      ? { clerkUserId: user.id }
      : "skip",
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
  if (useSupabaseMemberSelf && supabaseProfileQuery.error) {
    throw supabaseProfileQuery.error;
  }
  const profile = useSupabaseMemberSelf
    ? supabaseProfileQuery.data == null
      ? supabaseProfileQuery.data
      : { ...supabaseProfileQuery.data, _id: supabaseProfileQuery.data.id }
    : convexProfile;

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
  // form. Only genuinely-incomplete members may use the route.
  const mustRedirectRegistrationRoute =
    onCompleteProfilePath &&
    !onAdminPath &&
    !onAuthCallbackPath &&
    resolveCompleteProfileRouteAccess(experience) === "redirect";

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
