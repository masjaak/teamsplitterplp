import {
  ClerkProvider,
  ClerkLoaded,
  Show,
  SignIn,
  SignUp,
  TaskChooseOrganization,
  TaskResetPassword,
  TaskSetupMFA,
  useAuth,
  useSession,
  useUser,
} from "@clerk/tanstack-react-start";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Component, useEffect, useRef, useState, type ErrorInfo, type ReactNode } from "react";
import { ConvexProvider, useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { ConvexProviderWithClerk } from "convex/react-clerk";

import { Toaster } from "sonner";

import { PlpLoadingScreen, PlpSplash } from "../components/PlpLoadingScreen";
import { MobileShell } from "../components/MobileShell";

import appCss from "../styles.css?url";
import { getConvexClient, MISSING_CONVEX_URL_MESSAGE } from "../lib/convex";
import {
  isAdminPath,
  isAppLaunchPath,
  isAuthCallbackPath,
  isAuthPath,
  isPublicMarketingPath,
  captureRedirectTarget,
  buildOnboardingPath,
  getAuthRedirectUrls,
  getClerkAuthPathProps,
  DEFAULT_AUTHENTICATED_APP_ROUTE,
} from "../lib/auth-view";
import { plpClerkLocalization } from "../lib/clerk-localization";
import { RouteErrorBoundary } from "../components/RouteErrorBoundary";
import {
  buildRouteErrorDiagnostics,
  getAdminSessionState,
  getLastAdminActionContext,
} from "../lib/admin-runtime";
import { ClerkIdentifierInputPatch } from "../components/auth/ClerkIdentifierInputPatch";
import { PasswordRecovery } from "../components/auth/PasswordRecovery";
import { GlobalPortalGate } from "../components/PortalGate";
import { registerPlpServiceWorker } from "../lib/pwa-update-manager";
import { readStandaloneRootLaunchTarget } from "../lib/pwa-launch";
import { getRootBootState, getRootHydrationPhase } from "../lib/root-hydration-state";
import {
  canAccessMemberFeature,
  getEffectiveAccessTier,
  getCanonicalMemberStatus,
  type MemberVerificationState,
} from "../lib/member-status";
import { resolveMemberTab } from "../lib/member-shell";
import { resolveSessionGateState } from "../lib/auth-session-lifecycle";
import { resolvePendingReviewAccess } from "../lib/pending-review-access";
import {
  resolveCompleteProfileRouteAccess,
  resolveMemberExperience,
} from "../lib/member-experience";
import { PushSubscriptionLifecycle } from "../components/PushSubscriptionLifecycle";

// Strips Clerk's prebuilt card chrome (border/shadow/bg/padding) and
// hides its built-in header, so the <SignIn>/<SignUp> form blends into
// our own branded soft-card instead of rendering a card-inside-a-card.
// Values are appended as classNames; if a key name drifts in a future
// Clerk version it simply no-ops — auth keeps working.
const AUTH_CARD_APPEARANCE = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full border-0 shadow-none",
    card: "w-full border-0 bg-transparent p-0 shadow-none",
    header: "hidden",
  },
} as const;

function NotFoundComponent() {
  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-7xl font-bold text-foreground">404</h1>
        <h2 className="mt-4 text-xl font-semibold text-foreground">Page not found</h2>
        <p className="mt-2 text-sm text-muted-foreground">
          The page you're looking for doesn't exist or has been moved.
        </p>
        <div className="mt-6">
          <Link to="/" className="soft-button-primary inline-flex justify-center">
            Go home
          </Link>
        </div>
      </div>
    </div>
  );
}

function ErrorComponent({ error, reset }: { error: Error; reset: () => void }) {
  const session = getAdminSessionState();
  console.error(
    "[TanStackRootError] route failed",
    buildRouteErrorDiagnostics({
      error,
      adminSessionPresent: session.present,
      adminSessionValid: session.valid,
      actionContext: getLastAdminActionContext(),
    }),
  );
  const router = useRouter();

  return (
    <div className="flex min-h-screen items-center justify-center bg-background px-4">
      <div className="max-w-md text-center">
        <h1 className="text-xl font-semibold tracking-tight text-foreground">
          This page didn't load
        </h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Something went wrong on our end. You can try refreshing or head back home.
        </p>
        <div className="mt-6 flex flex-wrap justify-center gap-2">
          <button
            onClick={() => {
              router.invalidate();
              reset();
            }}
            className="soft-button-primary inline-flex justify-center"
          >
            Try again
          </button>
          <a href="/" className="soft-button-secondary inline-flex justify-center">
            Go home
          </a>
        </div>
      </div>
    </div>
  );
}

export const Route = createRootRouteWithContext<{ queryClient: QueryClient }>()({
  head: () => ({
    meta: [
      { charSet: "utf-8" },
      { name: "viewport", content: "width=device-width, initial-scale=1, viewport-fit=cover" },
      // Theme color matches the splash background — iOS uses this
      // for the status bar area when standalone (PWA installed).
      { name: "theme-color", content: "#F7F3EA" },
      // iOS PWA flags — make installed app feel native.
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
      { name: "apple-mobile-web-app-title", content: "Pak Login Pak" },
      { name: "mobile-web-app-capable", content: "yes" },
      { name: "plp-ui-baseline", content: "plp-public-v3-6cc" },
      { title: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        name: "description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { property: "og:title", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        property: "og:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        name: "twitter:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      {
        name: "twitter:image",
        content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2",
      },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "shortcut icon", href: "/favicon.ico?v=5" },
      { rel: "icon", type: "image/png", href: "/favicon.png?v=5" },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg?v=5" },
      { rel: "icon", type: "image/png", sizes: "16x16", href: "/favicon-16x16-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32x32-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "192x192", href: "/icons/plp-icon-192-v3.png?v=5" },
      { rel: "icon", type: "image/png", sizes: "512x512", href: "/icons/plp-icon-512-v3.png?v=5" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon-v3.png?v=5" },
      { rel: "manifest", href: "/manifest.webmanifest?v=6" },
      // Resource hints — open TCP / TLS to third-party origins early
      // so first request from React+Clerk doesn't pay full handshake.
      { rel: "preconnect", href: "https://fonts.googleapis.com" },
      { rel: "preconnect", href: "https://fonts.gstatic.com", crossOrigin: "anonymous" },
      { rel: "preconnect", href: "https://clerk.pakloginpak.web.id" },
      { rel: "dns-prefetch", href: "https://mellow-ermine-742.convex.cloud" },
    ],
  }),
  shellComponent: RootShell,
  component: RootComponent,
  notFoundComponent: NotFoundComponent,
  errorComponent: ErrorComponent,
});

function RootShell({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <head>
        <HeadContent />
      </head>
      <body className="min-h-screen">
        <ClerkBootErrorBoundary>
          <ClerkProvider telemetry={false} localization={plpClerkLocalization}>
            {children}
            <Scripts />
          </ClerkProvider>
        </ClerkBootErrorBoundary>
      </body>
    </html>
  );
}

class ClerkBootErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    const session = getAdminSessionState();
    console.error(
      "[ClerkBootErrorBoundary] initialization failed",
      buildRouteErrorDiagnostics({
        error,
        componentStack: info.componentStack ?? undefined,
        adminSessionPresent: session.present,
        adminSessionValid: session.valid,
        actionContext: getLastAdminActionContext(),
      }),
    );
  }

  render() {
    return this.state.failed ? <ClerkBootErrorScreen /> : this.props.children;
  }
}

function ClerkBootErrorScreen() {
  return (
    <main className="flex min-h-screen items-center justify-center bg-[var(--surface-frame)] px-4">
      <section className="soft-card w-full max-w-md p-7 text-center shadow-xl">
        <h1 className="text-lg font-bold text-[var(--ink)]">Sesi login belum berhasil dimuat.</h1>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Coba muat ulang halaman atau buka kembali lewat pakloginpak.web.id.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="soft-button-primary mt-6 w-full"
        >
          Coba Lagi
        </button>
      </section>
    </main>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const convex = getConvexClient();
  const [clientMounted, setClientMounted] = useState(false);

  useEffect(() => {
    setClientMounted(true);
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
    return registerPlpServiceWorker();
  }, []);

  // Detect path so the sign-up URL renders <SignUp /> instead of
  // <SignIn />. Both components run in the same auth-gated container
  // — only the visible Clerk card differs.
  const router = useRouter();
  const pathname = router.state.location.pathname;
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
  // Minimum splash duration so the pop animation has time to finish
  // even when Clerk SDK loads instantly (cached / fast network).
  // Reduced to 800ms — gives the pop animation enough time without
  // dragging boot perceived latency.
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
    isPublicMarketingRoute || isAdminRoute || (isAuthPath(pathname) && !isAuthCallbackRoute);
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

function AuthPage({
  authView,
  routing,
  path,
  signInRedirect,
  signUpRedirect,
  isSsoCallback,
  initiallySignedIn,
}: {
  authView: "sign-in" | "sign-up";
  routing: "path";
  path: "/sign-in" | "/sign-up";
  signInRedirect: string;
  signUpRedirect: string;
  isSsoCallback: boolean;
  initiallySignedIn: boolean;
}) {
  const [showPasswordRecovery, setShowPasswordRecovery] = useState(false);
  const initiallyActive = useRef(initiallySignedIn).current;

  useEffect(() => {
    if (authView !== "sign-in") setShowPasswordRecovery(false);
  }, [authView]);

  if (initiallyActive) return <ExistingSessionRedirect destination={signInRedirect} />;

  return (
    <>
      {isSsoCallback && <PlpLoadingScreen message="Lagi nyiapin akun lu Pak..." />}
      <main className="auth-shell page-shell calm flex min-h-screen items-center justify-center px-4 py-10">
        {!showPasswordRecovery && <ClerkIdentifierInputPatch />}
        <div className="w-full max-w-md">
          <div className="soft-card flex flex-col items-center px-5 py-7 sm:px-7">
            <img
              src="/plp-logo.png"
              alt="Pak Login Pak"
              className="h-16 w-16 rounded-2xl object-contain"
              loading="eager"
              onError={(event) => {
                const image = event.currentTarget as HTMLImageElement;
                if (!image.src.endsWith("/apple-touch-icon-v3.png")) {
                  image.src = "/apple-touch-icon-v3.png";
                }
              }}
            />
            <h1 className="hero-display-md mt-4 text-center">
              {authView === "sign-in" ? "Masuk PakLoginPak" : "Daftar dulu Pak"}
            </h1>
            <p className="mt-2 max-w-[18rem] text-center text-sm leading-relaxed text-[var(--ink-secondary)]">
              {authView === "sign-in"
                ? "Pakai email atau username yang udah lu daftarin."
                : "Biar data mabar, jadwal match, & notif turney lu aman."}
            </p>

            <div className="mt-6 w-full">
              {authView === "sign-in" ? (
                showPasswordRecovery ? (
                  <PasswordRecovery
                    redirectUrl={signInRedirect}
                    onBackToSignIn={() => setShowPasswordRecovery(false)}
                  />
                ) : (
                  <>
                    <SignIn
                      routing={routing}
                      path={path}
                      signUpUrl="/sign-up"
                      fallbackRedirectUrl={signInRedirect}
                      appearance={AUTH_CARD_APPEARANCE}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswordRecovery(true)}
                      className="mt-3 min-h-11 w-full text-sm font-medium underline"
                    >
                      Lupa Password?
                    </button>
                  </>
                )
              ) : (
                <SignUp
                  routing={routing}
                  path={path}
                  signInUrl="/sign-in"
                  fallbackRedirectUrl={signUpRedirect}
                  appearance={AUTH_CARD_APPEARANCE}
                />
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

function ExistingSessionRedirect({ destination }: { destination: string }) {
  const router = useRouter();
  const attemptedDestination = useRef<string | null>(null);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const [retryCycle, setRetryCycle] = useState(0);

  useEffect(() => {
    if (attemptedDestination.current !== null) return;
    attemptedDestination.current = destination;
    void router
      .navigate({ href: destination, replace: true })
      .catch(() => setNavigationFailed(true));
  }, [destination, retryCycle, router]);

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

  return <PlpLoadingScreen message="Ngecek profil lu Pak..." />;
}

function PendingSessionGate({ children }: { children: ReactNode }) {
  const { isLoaded, session } = useSession();
  const task = session?.currentTask?.key;
  const state = resolveSessionGateState({
    clerkLoaded: isLoaded,
    sessionStatus: session?.status ?? (isLoaded ? null : undefined),
    task,
  });

  if (state.state === "waiting_for_clerk" || state.state === "signed_out") {
    return <PlpLoadingScreen message="Menyelesaikan sesi login..." />;
  }
  if (state.state === "session_ready") {
    return <PushSubscriptionLifecycle>{children}</PushSubscriptionLifecycle>;
  }
  if (state.state === "session_task_pending" && state.task !== "unknown") {
    return (
      <main className="auth-shell page-shell calm flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          {state.task === "reset-password" ? (
            <TaskResetPassword
              redirectUrlComplete="/auth-callback"
              appearance={AUTH_CARD_APPEARANCE}
            />
          ) : state.task === "setup-mfa" ? (
            <TaskSetupMFA redirectUrlComplete="/auth-callback" appearance={AUTH_CARD_APPEARANCE} />
          ) : (
            <TaskChooseOrganization
              redirectUrlComplete="/auth-callback"
              appearance={AUTH_CARD_APPEARANCE}
            />
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--ink)]">Sesi login perlu diselesaikan.</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Lanjutkan langkah keamanan Clerk sebelum membuka aplikasi.
        </p>
        <Link to="/sign-in" className="soft-button-primary mt-5 inline-flex justify-center">
          Lanjutkan Login
        </Link>
      </section>
    </main>
  );
}

/**
 * Renders the signed-in app, but first checks if the Clerk user has
 * completed their profile. Routes:
 *   - profile loading       → PlpLoadingScreen overlay
 *   - profile === null      → force /complete-profile (block app)
 *   - profile exists        → normal app + UserButton
 *
 * `/complete-profile` itself is allowed even when profile is null so
 * the form can render. After successful submit, profile becomes
 * non-null and this component re-renders into the app.
 */
function SignedInWithProfileGate() {
  const { user, isLoaded: userLoaded } = useUser();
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

function InternalNavigationErrorScreen({ onRetry }: { onRetry: () => void }) {
  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--ink)]">
          Halaman tujuan belum berhasil dibuka.
        </h1>
        <button type="button" onClick={onRetry} className="soft-button-primary mt-5">
          Coba Lagi
        </button>
      </section>
    </main>
  );
}

function MemberVerificationStateScreen({
  status,
  profile,
}: {
  status: MemberVerificationState;
  profile: {
    needsReviewReason?: string | null;
    rejectedReason?: string | null;
    bannedReason?: string | null;
  };
}) {
  const meta =
    status === "needs_update"
      ? {
          title: "Update Data Member",
          body: "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member.",
          cta: "Update Data Member",
          href: "/profile",
        }
      : status === "pending_review"
        ? {
            title: "Pending Review",
            body: "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
            cta: "Lihat / edit data",
            href: "/profile",
          }
        : status === "needs_review"
          ? {
              title: "Perlu Dicek Lagi",
              body:
                profile.needsReviewReason ||
                "Admin butuh data tambahan sebelum akses member dibuka. Cek dan submit ulang data lu.",
              cta: "Lengkapi data",
              href: "/complete-profile",
            }
          : {
              title: status === "banned" ? "Akses Diblokir" : "Belum Bisa Diapprove",
              body:
                profile.bannedReason ||
                profile.rejectedReason ||
                "Data belum bisa diapprove. Hubungi admin PLP kalau merasa ini keliru.",
              cta: "Buka profil",
              href: "/profile",
            };

  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center sm:p-7">
        <p className="eyebrow">Verifikasi Member</p>
        <h1 className="hero-display-md mt-1">{meta.title}</h1>
        <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">{meta.body}</p>
        <a href={meta.href} className="soft-button-primary mt-5 inline-flex justify-center">
          {meta.cta}
        </a>
      </section>
    </main>
  );
}
