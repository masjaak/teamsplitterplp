import {
  ClerkProvider,
  ClerkLoaded,
  Show,
  SignIn,
  SignUp,
  useAuth,
  useUser,
} from "@clerk/tanstack-react-start";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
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
import { ClerkIdentifierInputPatch } from "../components/auth/ClerkIdentifierInputPatch";
import { GlobalPortalGate } from "../components/PortalGate";
import { registerPlpServiceWorker } from "../lib/pwa-update-manager";
import { readStandaloneRootLaunchTarget } from "../lib/pwa-launch";
import {
  canAccessMemberFeature,
  getCanonicalMemberStatus,
  type MemberVerificationState,
} from "../lib/member-status";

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
  console.error(error);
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
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function(){
                if(typeof window==="undefined")return;
                var isPwa=window.matchMedia("(display-mode: standalone)").matches||(window.navigator.standalone===true);
                if(!isPwa)return;
                var p=window.location.pathname;
                var skip=["/app-launch","/home","/room","/map","/history","/profile","/sign-in","/sign-up","/auth-callback","/complete-profile","/jadwal","/t","/team","/admin","/about","/faq","/distribution-map","/turnamen","/upcoming-event","/members","/mabar-mlbb-malam","/komunitas-mlbb-indonesia","/komunitas-mobile-legends-bapak-bapak","/turnamen-mlbb-komunitas","/jadwal-turnamen","/sponsor-komunitas-gaming"];
                for(var i=0;i<skip.length;i++){if(p===skip[i]||p.indexOf(skip[i]+"/")===0)return;}
                if(p==="/"||p===""){window.location.replace("/app-launch?source=pwa");}
              })();
            `,
          }}
        />
      </head>
      <body>
        <script
          dangerouslySetInnerHTML={{
            __html: `
              (function () {
                if (typeof window === "undefined") return;
                var RECOVERY_KEY = "plp-sw-recovered";
                var RECOVERY_MAX = 3;
                function readAttempts() {
                  try {
                    var raw = sessionStorage.getItem(RECOVERY_KEY);
                    return raw ? JSON.parse(raw) : { count: 0, startedAt: Date.now() };
                  } catch (_) {
                    return { count: 0, startedAt: Date.now() };
                  }
                }
                function showManualReload() {
                  if (document.getElementById("plp-reload-fallback")) return;
                  var wrap = document.createElement("div");
                  wrap.id = "plp-reload-fallback";
                  wrap.style.cssText = "position:fixed;left:0;right:0;bottom:24px;z-index:9999;display:flex;justify-content:center;font-family:system-ui";
                  var button = document.createElement("button");
                  button.type = "button";
                  button.textContent = "Reload app";
                  button.style.cssText = "border:0;border-radius:999px;background:#111827;color:#fff;padding:10px 16px;font:700 13px system-ui;box-shadow:0 10px 30px rgba(0,0,0,.18)";
                  button.onclick = function () {
                    try { sessionStorage.removeItem(RECOVERY_KEY); } catch (_) {}
                    window.location.reload();
                  };
                  wrap.appendChild(button);
                  document.body && document.body.appendChild(wrap);
                }
                function recover(reason) {
                  var root = document.documentElement;
                  if (root && root.dataset && root.dataset.plpHydrated === "true") return;
                  var attempts = readAttempts();
                  if (Date.now() - attempts.startedAt > 60000) {
                    attempts = { count: 0, startedAt: Date.now() };
                  }
                  if (attempts.count >= RECOVERY_MAX) {
                    showManualReload();
                    return;
                  }
                  attempts.count += 1;
                  try { sessionStorage.setItem(RECOVERY_KEY, JSON.stringify(attempts)); } catch (_) {}
                  var note = document.createElement("p");
                  note.textContent = "Reloading app...";
                  note.style.cssText = "position:fixed;left:0;right:0;bottom:24px;z-index:9999;text-align:center;font:600 13px system-ui;color:#6b6b6b";
                  document.body && document.body.appendChild(note);
                  Promise.all([
                    "serviceWorker" in navigator
                      ? navigator.serviceWorker.getRegistrations().then(function (regs) {
                          return Promise.all(regs.map(function (reg) { return reg.unregister(); }));
                        })
                      : Promise.resolve(),
                    "caches" in window
                      ? caches.keys().then(function (keys) {
                          return Promise.all(keys.filter(function (key) {
                            return key.indexOf("plp-") === 0;
                          }).map(function (key) { return caches.delete(key); }));
                        })
                      : Promise.resolve()
                  ]).finally(function () {
                    var url = new URL(window.location.href);
                    url.searchParams.set("plp_sw_reset", String(Date.now()));
                    if (reason) url.searchParams.set("plp_recovery", reason);
                    window.location.replace(url.toString());
                  });
                }
                window.addEventListener("error", function (event) {
                  var target = event && event.target;
                  var src = target && (target.src || target.href);
                  if (typeof src === "string" && src.indexOf("/assets/") !== -1) {
                    window.setTimeout(function () { recover("asset-error"); }, 50);
                  }
                }, true);
                window.addEventListener("unhandledrejection", function (event) {
                  var reason = event && event.reason;
                  var text = String((reason && (reason.message || reason.name)) || reason || "");
                  if (text.indexOf("Failed to fetch dynamically imported module") !== -1 || text.indexOf("/assets/") !== -1) {
                    window.setTimeout(function () { recover("chunk-error"); }, 50);
                  }
                });
                window.setTimeout(function () { recover("hydration-timeout"); }, 6000);
              })();
            `,
          }}
        />
        <ClerkProvider telemetry={false} localization={plpClerkLocalization}>
          {children}
          <Scripts />
        </ClerkProvider>
      </body>
    </html>
  );
}

function RootComponent() {
  const { queryClient } = Route.useRouteContext();
  const convex = getConvexClient();

  useEffect(() => {
    if (typeof document === "undefined") return;
    document.documentElement.dataset.plpHydrated = "true";
    try {
      window.sessionStorage.removeItem("plp-sw-recovered");
    } catch {
      // Non-fatal: recovery only needs best-effort session storage.
    }
  }, []);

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
  const isPublicRoomRoute = pathname.startsWith("/room/");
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
  const { isLoaded: clerkLoaded } = useAuth();
  useEffect(() => {
    if (!clerkLoaded) return;
    const target = readStandaloneRootLaunchTarget(pathname);
    if (!target) return;
    void router.navigate({ to: "/home", search: { source: "pwa" }, replace: true });
  }, [clerkLoaded, pathname, router]);
  const isSsoCallback = hash.includes("sso-callback") || hash.includes("verify");
  // Public marketing, public room, and admin routes render WITHOUT Clerk
  // on the first pass. Admin owns auth via adminSessions, so routing it
  // through ClerkLoaded leaves the server tree nearly empty and causes
  // client hydration to diverge once the real admin UI mounts.
  const canRenderWithoutAuth = isPublicMarketingRoute || isPublicRoomRoute || isAdminRoute;
  const usePublicConvexProvider =
    isPublicMarketingRoute || isAdminRoute || (isAuthPath(pathname) && !isAuthCallbackRoute);
  const showBootSplash =
    !isSsoCallback &&
    !canRenderWithoutAuth &&
    !isAppLaunchRoute &&
    (!clerkLoaded || !bootHoldElapsed);
  useEffect(() => {
    if (clerkLoaded) return;
    const slow = window.setTimeout(() => setBootSlow(true), 2200);
    const timeout = window.setTimeout(() => setBootTimedOut(true), 8000);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(timeout);
    };
  }, [clerkLoaded]);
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

  const appContent = isAppLaunchRoute ? (
    <RouteErrorBoundary>
      <Outlet />
    </RouteErrorBoundary>
  ) : (
    <>
      {showBootSplash &&
        (bootTimedOut ? (
          <div className="fixed inset-0 z-[60] flex items-center justify-center bg-[var(--surface-frame)] px-4">
            <div className="soft-card flex max-w-md flex-col items-center gap-5 p-8 text-center shadow-xl">
              <div className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-destructive/10 text-destructive">
                <svg
                  xmlns="http://www.w3.org/2000/svg"
                  width="28"
                  height="28"
                  viewBox="0 0 24 24"
                  fill="none"
                  stroke="currentColor"
                  strokeWidth="2"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  className="text-red-500"
                >
                  <circle cx="12" cy="12" r="10" />
                  <line x1="12" x2="12" y1="8" y2="12" />
                  <line x1="12" x2="12.01" y1="16" y2="16" />
                </svg>
              </div>
              <div>
                <h2 className="text-lg font-bold text-[var(--ink)]">Gagal Menghubungkan Auth</h2>
                <p className="mt-2 text-sm text-[var(--ink-secondary)] leading-relaxed">
                  Sistem autentikasi (Clerk) tidak dapat dihubungi. Hal ini biasanya terjadi jika
                  variabel lingkungan
                  <code className="mx-1 rounded bg-[var(--surface-frame)] px-1.5 py-0.5 text-xs text-destructive font-mono">
                    VITE_CLERK_PUBLISHABLE_KEY
                  </code>
                  belum dikonfigurasi di Vercel atau nilainya tidak valid.
                </p>
                <p className="mt-3 text-xs text-[var(--ink-muted)]">
                  Silakan hubungi administrator untuk memeriksa konfigurasi Clerk Production.
                </p>
              </div>
              <div className="flex w-full flex-col gap-2 mt-4">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="soft-button-primary w-full"
                >
                  Refresh Halaman
                </button>
                <Link to="/" className="soft-button-secondary w-full text-center">
                  Kembali ke Beranda
                </Link>
              </div>
            </div>
          </div>
        ) : bootSlow ? (
          <PlpLoadingScreen message="Lagi nyambungin sesi lu Pak..." />
        ) : (
          <PlpSplash />
        ))}
      {!clerkLoaded && canRenderWithoutAuth && (
        <RouteErrorBoundary>
          <Outlet />
        </RouteErrorBoundary>
      )}
      <ClerkLoaded>
        <Show when="signed-in">
          {/* User is logged in — gate by profile completion. */}
          {isAuthPath(pathname) ? (
            <SignedInAuthPageRedirect target={authRedirectTarget} />
          ) : isPublicMarketingRoute || isAdminRoute || isAuthCallbackRoute ? (
            <RouteErrorBoundary>
              <Outlet />
            </RouteErrorBoundary>
          ) : (
            <GlobalPortalGate pathname={pathname}>
              <SignedInWithProfileGate />
            </GlobalPortalGate>
          )}
        </Show>
        <Show when="signed-out">
          {/* Clerk's OAuth callback step shows an empty card with a tiny
              spinner — overlay our branded loading screen so the user
              sees "Pak Login Pak" instead. The Clerk component still
              mounts behind it so OAuth handshake completes. */}
          {isPublicRoomRoute || isAdminRoute || isPublicMarketingRoute || isAuthCallbackRoute ? (
            <RouteErrorBoundary>
              {isPublicMarketingRoute ? (
                <Outlet />
              ) : (
                <GlobalPortalGate pathname={pathname}>
                  <Outlet />
                </GlobalPortalGate>
              )}
            </RouteErrorBoundary>
          ) : (
            <>
              {isSsoCallback && <PlpLoadingScreen message="Lagi nyiapin akun lu Pak..." />}
              <main className="auth-shell page-shell calm flex min-h-screen items-center justify-center px-4 py-10">
                {/* Relaxes Clerk's identifier input type=email → text
                        so usernames aren't blocked by browser validation.
                        Scoped to .auth-shell; renders nothing. */}
                <ClerkIdentifierInputPatch />
                <div className="w-full max-w-md">
                  {/* One unified card: PLP branding + Clerk form. The
                        Clerk component's own card chrome + header are
                        stripped via `appearance` so it blends into this
                        single soft-card instead of looking like a
                        card-inside-a-card. */}
                  <div className="soft-card flex flex-col items-center px-5 py-7 sm:px-7">
                    <img
                      src="/plp-logo.png"
                      alt="Pak Login Pak"
                      className="h-16 w-16 rounded-2xl object-contain"
                      loading="eager"
                      onError={(e) => {
                        const img = e.currentTarget as HTMLImageElement;
                        if (!img.src.endsWith("/apple-touch-icon-v3.png")) {
                          img.src = "/apple-touch-icon-v3.png";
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
                        <SignIn
                          routing={clerkAuthPathProps.routing}
                          path={clerkAuthPathProps.path}
                          signUpUrl="/sign-up"
                          fallbackRedirectUrl={authRedirectUrls.signIn.fallbackRedirectUrl}
                          appearance={AUTH_CARD_APPEARANCE}
                        />
                      ) : (
                        <SignUp
                          routing={clerkAuthPathProps.routing}
                          path={clerkAuthPathProps.path}
                          signInUrl="/sign-in"
                          fallbackRedirectUrl={authRedirectUrls.signUp.fallbackRedirectUrl}
                          appearance={AUTH_CARD_APPEARANCE}
                        />
                      )}
                    </div>
                  </div>
                </div>
              </main>
            </>
          )}
        </Show>
      </ClerkLoaded>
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

function SignedInAuthPageRedirect({ target }: { target: string | null }) {
  useEffect(() => {
    const params = target ? `?redirectTo=${encodeURIComponent(target)}` : "";
    window.location.replace(`/auth-callback${params}`);
  }, [target]);

  return <PlpLoadingScreen message="Ngecek profil lu Pak..." />;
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

  if (onAuthCallbackPath) {
    return (
      <RouteErrorBoundary>
        <Outlet />
      </RouteErrorBoundary>
    );
  }

  if (onAdminPath) {
    return (
      <RouteErrorBoundary>
        <Outlet />
      </RouteErrorBoundary>
    );
  }

  // Loading state — Clerk user still resolving OR profile query still
  // in flight.
  if (!userLoaded || profile === undefined) {
    return <PlpLoadingScreen message="Loading profil lu Pak..." />;
  }

  // Profile not yet created — force onboarding.
  if (profile === null && !onCompleteProfilePath && !onAdminPath) {
    if (typeof window !== "undefined") {
      // Hard redirect since TanStack Router navigation here might
      // bounce due to render order. Hard nav is reliable + fast.
      // Carry where they wanted to go so onboarding returns them there.
      const target = captureRedirectTarget(pathname, window.location.search);
      window.location.replace(buildOnboardingPath(target));
    }
    return <PlpLoadingScreen message="Mengarahkan ke onboarding..." />;
  }

  // Signed-in members must never sit on the auth pages (/sign-up,
  // /sign-in). Profile-null was already bounced to onboarding above;
  // a complete profile goes home. Hard nav for the same render-order
  // reliability as the onboarding bounce.
  if (profile !== null && isAuthPath(pathname)) {
    if (typeof window !== "undefined") {
      window.location.replace(DEFAULT_AUTHENTICATED_APP_ROUTE);
    }
    return <PlpLoadingScreen message="Mengarahkan..." />;
  }

  const allowedForUnverified =
    onCompleteProfilePath || pathname === "/profile" || pathname.startsWith("/profile/");
  if (profile !== null && !canAccessMemberFeature(profile) && !allowedForUnverified) {
    return (
      <MemberVerificationStateScreen status={getCanonicalMemberStatus(profile)} profile={profile} />
    );
  }

  // Member routes get the PWA shell (5-tab bottom nav). Admin routes
  // stay desktop-only — bracket editor etc. need wider screens.
  const memberShellRoutes = ["/home", "/jadwal", "/map", "/history", "/profile"];
  const showMobileShell =
    memberShellRoutes.some((r) => pathname === r || pathname.startsWith(r + "/")) &&
    !pathname.startsWith("/admin");

  return (
    <>
      {showMobileShell ? (
        <MobileShell>
          {/* Boundary INSIDE the shell — a page render error (e.g. a
              Convex fn not yet deployed to this env) shows a graceful
              fallback while the bottom nav stays alive, so the user
              can tap to a working tab instead of the whole app dying. */}
          <RouteErrorBoundary>
            <Outlet />
          </RouteErrorBoundary>
        </MobileShell>
      ) : (
        <RouteErrorBoundary>
          <Outlet />
        </RouteErrorBoundary>
      )}
    </>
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
