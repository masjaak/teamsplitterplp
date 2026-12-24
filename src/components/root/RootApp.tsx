import { ClerkLoaded, Show, useAuth } from "@clerk/tanstack-react-start";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { lazy, Suspense, useEffect, useState } from "react";
import { ConvexProvider } from "convex/react";
import { Outlet, useRouter } from "@tanstack/react-router";
import { ConvexProviderWithClerk } from "convex/react-clerk";
import { Toaster } from "sonner";
import { PlpLoadingScreen, PlpSplash } from "../PlpLoadingScreen";
import { RuntimeConnectionBanner } from "../RuntimeConnectionBanner";
import { getConvexClient, getRuntimeClient, MISSING_CONVEX_URL_MESSAGE } from "@/lib/convex";
import {
  isAdminPath,
  isAppLaunchPath,
  isAuthCallbackPath,
  isAuthPath,
  isPublicMarketingPath,
  isConvexFreeRoute,
  needsMemberSession,
  captureRedirectTarget,
  getAuthRedirectUrls,
  getClerkAuthPathProps,
  getSignedOutAuthHref,
} from "@/lib/auth-view";
import { registerPlpServiceWorker } from "@/lib/pwa-update-manager";
import { readStandaloneRootLaunchTarget } from "@/lib/pwa-launch";
import {
  getRootBootState,
  getRootHydrationPhase,
  getRootRenderPath,
  isSpaShellDocument,
} from "@/lib/root-hydration-state";
import { GlobalPortalGate } from "../PortalGate";
import { RouteErrorBoundary } from "../RouteErrorBoundary";
import { PushSubscriptionLifecycle } from "../PushSubscriptionLifecycle";
import { AuthPage, ExistingSessionRedirect, PendingSessionGate } from "./AuthFlowComponents";
import { SignedInWithProfileGate } from "./SignedInWithProfileGate";
import { ClerkBootErrorScreen } from "./RootShell";
const SupabaseAdminPendingRoute = lazy(() =>
  import("@/features/admin/recovery/SupabaseAdminPendingRoute").then((m) => ({
    default: m.SupabaseAdminPendingRoute,
  })),
);
const MemberRecoveryPage = lazy(() =>
  import("@/features/member-recovery/MemberRecoveryPage").then((m) => ({
    default: m.MemberRecoveryPage,
  })),
);
const AdminRecoveryPage = lazy(() =>
  import("@/features/admin/recovery/AdminRecoveryPage").then((m) => ({
    default: m.AdminRecoveryPage,
  })),
);
import { isSupabaseDevRoomsRoute as ownsStagingSupabaseRoomsRoute } from "@/lib/plp-supabase-public-rooms-config";
import { isSupabaseMemberRuntime, type MemberRuntimeEnv } from "@/lib/plp-supabase-member-core";
import { getSupabaseDevRoomsEnvFromVite } from "@/lib/plp-supabase-dev-config";
import {
  isCanonicalRuntimeEnabled,
  isSupabaseAdminShellRuntime,
  isSupabaseReadyAdminPath,
} from "@/lib/plp-supabase-admin";

export function RootApp({ queryClient }: { queryClient: QueryClient }) {
  const [clientMounted, setClientMounted] = useState(false);

  useEffect(() => {
    setClientMounted(true);
  }, []);

  // A tab or PWA still running an older release requests chunks that no longer exist:
  // reload once to pick up the current build instead of failing to open.
  useEffect(() => {
    const onPreloadError = (event: Event) => {
      if (sessionStorage.getItem("plp-preload-reload") === "1") return;
      sessionStorage.setItem("plp-preload-reload", "1");
      event.preventDefault();
      window.location.reload();
    };
    window.addEventListener("vite:preloadError", onPreloadError);
    return () => window.removeEventListener("vite:preloadError", onPreloadError);
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") return;
    if (!clientMounted) return;
    document.documentElement.dataset.plpHydrated = "true";
    try {
      window.sessionStorage.removeItem("plp-sw-recovered");
    } catch {
      // Non-fatal: recovery only needs best-effort session storage.
    }
  }, [clientMounted]);

  useEffect(() => {
    // No service worker on isolated recovery: avoid cached legacy Convex app shells.
    if (typeof window !== "undefined" && window.location.pathname === "/admin/recovery") return;
    return registerPlpServiceWorker();
  }, []);

  // Detect path so the sign-up URL renders <SignUp /> instead of
  // <SignIn />. Both components run in the same auth-gated container
  // — only the visible Clerk card differs.
  const router = useRouter();
  const pathname = getRootRenderPath({
    pathname: router.state.location.pathname,
    clientMounted,
    shellDocument: isSpaShellDocument(),
  });
  // Isolated DEV admin recovery must never mount Convex hooks or PushSubscriptionLifecycle.
  const prodCoreCutover =
    import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    ["supabase_prod_core", "vercel_neon"].includes(import.meta.env.VITE_PLP_BACKEND_SOURCE as string);
  const neonBackendSelected = import.meta.env.VITE_PLP_BACKEND_SOURCE === "vercel_neon";
  const vercelNeonRuntime =
    import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT === "production" &&
    import.meta.env.VITE_PLP_BACKEND_SOURCE === "vercel_neon" &&
    import.meta.env.VITE_PLP_RUNTIME_URL === "/api/plp-runtime";
  // Convex-compatible Supabase runtime: canonical routes use their original Convex code paths.
  const canonicalRuntime =
    isCanonicalRuntimeEnabled({
      VITE_PLP_CONVEX_RUNTIME: import.meta.env.VITE_PLP_CONVEX_RUNTIME,
    }) && getRuntimeClient() !== null;
  const supabaseMemberRuntime =
    !canonicalRuntime && isSupabaseMemberRuntime(import.meta.env as MemberRuntimeEnv);
  const isSupabaseMemberAppLaunchRoute = supabaseMemberRuntime && isAppLaunchPath(pathname);
  const isSupabaseDevRoomsRoute =
    !canonicalRuntime &&
    ownsStagingSupabaseRoomsRoute(
      {
        VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT,
        VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE,
      },
      pathname,
    );
  const isConvexFreeRouteForPath = isConvexFreeRoute(pathname);
  const isSupabaseAdminShell = isSupabaseAdminShellRuntime(
    getSupabaseDevRoomsEnvFromVite(),
    pathname,
  );
  // The public landing owns only sanitized Supabase data and R2 media.
  // It must never mount disabled Convex subscriptions, including on production.
  const isSupabasePublicLandingRoute = pathname === "/";
  const isSupabaseAdminRecoveryRoute =
    (pathname === "/admin/recovery" && !neonBackendSelected) ||
    // Recovery only when production admin cannot reach a matching PROD Supabase binding.
    (prodCoreCutover &&
      !neonBackendSelected &&
      !vercelNeonRuntime &&
      isAdminPath(pathname) &&
      !isSupabaseAdminShell &&
      !canonicalRuntime);
  // Recovery scoped to the broken authenticated routes; public landing stays unchanged.
  const isSupabaseMemberCoreRoute =
    supabaseMemberRuntime &&
    (pathname === "/profile" ||
      pathname.startsWith("/profile/") ||
      pathname === "/complete-profile" ||
      pathname === "/home" ||
      pathname === "/sign-in" ||
      pathname === "/sign-up" ||
      pathname === "/auth-callback");
  const usesConvexRuntime =
    !isSupabasePublicLandingRoute &&
    !isSupabaseAdminRecoveryRoute &&
    !isSupabaseMemberCoreRoute &&
    !isSupabaseMemberAppLaunchRoute &&
    !isSupabaseDevRoomsRoute &&
    !isSupabaseAdminShell &&
    !isConvexFreeRouteForPath;
  const convex = usesConvexRuntime ? getConvexClient() : null;
  const clerkAuthPathProps = getClerkAuthPathProps(pathname);
  const authView = clerkAuthPathProps.authView;
  // The exact alias must mount its client-router <Navigate>; running
  // this redirect in beforeLoad would turn a direct request into HTTP 307.
  const isPublicRoomRoute = pathname === "/room" || pathname.startsWith("/room/");
  // Admin routes own their auth via AdminLoginGate (server-side
  // adminToken). Treat them like public-room paths in this Clerk
  // gate — admin must reach the page without being forced through
  // Clerk first. See `auth-view.test.ts → isAdminPath` for the
  // state machine guard.
  const isAdminRoute = isAdminPath(pathname);
  const isAuthCallbackRoute = isAuthCallbackPath(pathname);
  // Public marketing / public-safe pages (landing, /about, /turnamen,
  // /faq, /distribution-map) render for SIGNED-OUT visitors too — no Clerk wall.
  const isAppLaunchRoute = isAppLaunchPath(pathname);
  const isPublicMarketingRoute = isPublicMarketingPath(pathname);
  // Preserve where a signed-out visitor wanted to go: after sign-up →
  // onboarding (carrying the target), after sign-in → straight there.
  const authRedirectTarget = captureRedirectTarget(
    pathname,
    typeof window !== "undefined" ? window.location.search : "",
  );
  const authRedirectUrls = getAuthRedirectUrls(authRedirectTarget);

  // Detect Clerk's OAuth callback step ("/sign-up#/sso-callback" or
  // "/#/sso-callback") so we can paint our PLP-branded overlay instead
  // of Clerk's empty white card while the handshake completes. The
  // hash isn't reactive in TanStack Router (it lives outside the
  // router's location), so we listen to `hashchange` directly.
  const [hash, setHash] = useState<string>(() =>
    typeof window === "undefined" ? "" : window.location.hash,
  );
  // Splash hold: while Clerk is still loading, show the splash for 800ms before the loading copy;
  // a loaded Clerk skips it (MEMBER-PERF-001, see getRootBootState).
  const [bootHoldElapsed, setBootHoldElapsed] = useState(false);
  const [bootSlow, setBootSlow] = useState(false);
  const [bootTimedOut, setBootTimedOut] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setBootHoldElapsed(true), 800);
    return () => clearTimeout(t);
  }, []);
  // Combined splash condition — single render path so the pop
  // animation only plays once. Was bug: ClerkLoading <PlpSplash/>
  // and the bootHoldElapsed gate used to render two SEPARATE
  // splash instances; when ClerkLoaded fired before bootHold
  // elapsed, the inner unmounted+remounted causing the pop to
  // restart, looking like "two splashes".
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  // The session hint was out of date (expired session): read as a guest right away.
  useEffect(() => {
    if (clerkLoaded && !isSignedIn) getRuntimeClient()?.stopHoldingReads();
  }, [clerkLoaded, isSignedIn]);
  const showPublicRoomShell = isSignedIn && pathname.startsWith("/room/");
  useEffect(() => {
    if (!clientMounted) return;
    const target = readStandaloneRootLaunchTarget(pathname);
    if (!target) return;
    void router.navigate({ href: target, replace: true });
  }, [clientMounted, pathname, router]);
  const isSsoCallback = hash.includes("sso-callback") || hash.includes("verify");
  // Public marketing, public room, and admin routes render WITHOUT Clerk
  // on the first pass. Admin owns auth via adminSessions, so routing it
  // through ClerkLoaded leaves the server tree nearly empty and causes
  // client hydration to diverge once the real admin UI mounts.
  const canRenderWithoutAuth =
    isAppLaunchRoute || isPublicMarketingRoute || isPublicRoomRoute || isAdminRoute;
  const renderPublicImmediately = pathname === "/";
  const usePublicConvexProvider =
    (isPublicMarketingRoute && !needsMemberSession(pathname)) ||
    isAdminRoute ||
    (isAuthPath(pathname) && !isAuthCallbackRoute);
  const hydrationPhase = getRootHydrationPhase({
    clientMounted,
    clerkLoaded,
    canRenderWithoutAuth,
    renderPublicImmediately,
  });
  const bootState = getRootBootState({
    clientMounted,
    clerkLoaded,
    clerkFailed: false,
    bootHoldElapsed,
    slowElapsed: bootSlow,
    terminalElapsed: bootTimedOut,
  });
  useEffect(() => {
    if (hydrationPhase !== "neutral") return;
    const slow = window.setTimeout(() => setBootSlow(true), 2200);
    const timeout = window.setTimeout(() => setBootTimedOut(true), 8000);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(timeout);
    };
  }, [hydrationPhase]);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    window.addEventListener("popstate", update);
    // Hash can also change without a hashchange event (Clerk pushes
    // history state directly during the OAuth flow). Poll quickly only
    // during callback verification, then back off while the app is idle.
    let cancelled = false;
    let t: number | undefined;
    const poll = () => {
      if (cancelled) return;
      update();
      const activeAuthHash =
        window.location.hash.includes("sso-callback") || window.location.hash.includes("verify");
      t = window.setTimeout(poll, activeAuthHash ? 200 : 1000);
    };
    t = window.setTimeout(poll, 200);
    return () => {
      cancelled = true;
      window.removeEventListener("hashchange", update);
      window.removeEventListener("popstate", update);
      if (t !== undefined) window.clearTimeout(t);
    };
  }, []);
  // This route has an independent Supabase admin login and RBAC. Bypass *all*
  // Convex providers, profile gates, push lifecycle, and missing-Convex guard.
  // Keep this branch after the unconditional hooks above for stable React hook order.
  if (isSupabasePublicLandingRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isSupabaseAdminRecoveryRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          {pathname === "/admin/recovery" ? (
            <Outlet />
          ) : (
            <Suspense fallback={<PlpLoadingScreen />}>
              <AdminRecoveryPage />
            </Suspense>
          )}
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isSupabaseAdminShell) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          {isSupabaseReadyAdminPath(pathname) ? (
            <Outlet />
          ) : clientMounted ? (
            // Admin session lives in browser storage; render after mount to match SSR.
            <Suspense fallback={<PlpLoadingScreen />}>
              <SupabaseAdminPendingRoute pathname={pathname} />
            </Suspense>
          ) : null}
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isSupabaseMemberCoreRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          <Suspense fallback={<PlpLoadingScreen />}>
            <MemberRecoveryPage />
          </Suspense>
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isSupabaseMemberAppLaunchRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isSupabaseDevRoomsRoute) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (isConvexFreeRouteForPath) {
    return (
      <QueryClientProvider client={queryClient}>
        <RouteErrorBoundary key={pathname}>
          <Outlet />
        </RouteErrorBoundary>
      </QueryClientProvider>
    );
  }
  if (!convex) {
    return (
      <main className="flex min-h-screen items-center justify-center bg-background px-4">
        <div className="max-w-md rounded-xl border border-border bg-card p-6 text-center">
          <h1 className="text-lg font-semibold text-foreground">
            App belum terhubung ke database.
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">{MISSING_CONVEX_URL_MESSAGE}</p>
          <p className="mt-3 text-xs text-muted-foreground">
            Set <code className="rounded bg-secondary px-1.5 py-0.5">VITE_CONVEX_URL</code> di
            environment variables, lalu redeploy.
          </p>
        </div>
      </main>
    );
  }

  const publicRouteOutlet = (
    <RouteErrorBoundary key={pathname}>
      <Outlet />
    </RouteErrorBoundary>
  );
  const appContent = (
    <>
      <RuntimeConnectionBanner />
      {hydrationPhase !== "public" && bootState === "initial_splash" && <PlpSplash />}
      {hydrationPhase !== "public" &&
        (bootState === "clerk_loading" || bootState === "clerk_slow") && (
          <PlpLoadingScreen
            title="Menyiapkan sesi login..."
            message="Tunggu sebentar, Pak. Sistem sedang menyambungkan akun."
          />
        )}
      {hydrationPhase !== "public" && bootState === "clerk_error" && <ClerkBootErrorScreen />}
      {hydrationPhase === "public" &&
        (showPublicRoomShell ? (
          <SignedInWithProfileGate />
        ) : isAdminRoute ? (
          <PushSubscriptionLifecycle>{publicRouteOutlet}</PushSubscriptionLifecycle>
        ) : (
          publicRouteOutlet
        ))}
      {hydrationPhase === "auth-ready" && bootState === "auth_ready" && (
        <ClerkLoaded>
          {isAuthPath(pathname) && !isAuthCallbackRoute ? (
            <AuthPage
              authView={authView}
              routing={clerkAuthPathProps.routing}
              path={clerkAuthPathProps.path}
              signInRedirect={authRedirectUrls.signIn.fallbackRedirectUrl}
              signUpRedirect={authRedirectUrls.signUp.fallbackRedirectUrl}
              isSsoCallback={isSsoCallback}
              initiallySignedIn={Boolean(isSignedIn)}
            />
          ) : (
            <>
              <Show when="signed-in" treatPendingAsSignedOut={false}>
                <PendingSessionGate>
                  {isPublicMarketingRoute || isAdminRoute || isAuthCallbackRoute ? (
                    <RouteErrorBoundary key={pathname}>
                      <Outlet />
                    </RouteErrorBoundary>
                  ) : (
                    <GlobalPortalGate pathname={pathname}>
                      <RouteErrorBoundary key={pathname}>
                        <SignedInWithProfileGate />
                      </RouteErrorBoundary>
                    </GlobalPortalGate>
                  )}
                </PendingSessionGate>
              </Show>
              <Show when="signed-out" treatPendingAsSignedOut={false}>
                {isPublicRoomRoute ||
                isAdminRoute ||
                isPublicMarketingRoute ||
                isAuthCallbackRoute ? (
                  <RouteErrorBoundary key={pathname}>
                    {isPublicMarketingRoute ? (
                      <Outlet />
                    ) : (
                      <GlobalPortalGate pathname={pathname}>
                        <Outlet />
                      </GlobalPortalGate>
                    )}
                  </RouteErrorBoundary>
                ) : getSignedOutAuthHref(pathname, authRedirectTarget) ? (
                  <ExistingSessionRedirect
                    destination={getSignedOutAuthHref(pathname, authRedirectTarget)!}
                  />
                ) : (
                  <AuthPage
                    authView={authView}
                    routing={clerkAuthPathProps.routing}
                    path={clerkAuthPathProps.path}
                    signInRedirect={authRedirectUrls.signIn.fallbackRedirectUrl}
                    signUpRedirect={authRedirectUrls.signUp.fallbackRedirectUrl}
                    isSsoCallback={isSsoCallback}
                    initiallySignedIn={false}
                  />
                )}
              </Show>
            </>
          )}
        </ClerkLoaded>
      )}
      <Toaster position="top-center" richColors />
    </>
  );

  return (
    <QueryClientProvider client={queryClient}>
      {usePublicConvexProvider ? (
        <ConvexProvider client={convex}>{appContent}</ConvexProvider>
      ) : (
        <ConvexProviderWithClerk client={convex} useAuth={useAuth}>
          {appContent}
        </ConvexProviderWithClerk>
      )}
    </QueryClientProvider>
  );
}
