import { ClerkProvider, Show, SignIn, SignUp, UserButton } from "@clerk/tanstack-react-start";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import {
  Outlet,
  Link,
  createRootRouteWithContext,
  useRouter,
  HeadContent,
  Scripts,
} from "@tanstack/react-router";
import { ConvexProvider } from "convex/react";

import { Toaster } from "sonner";

import { PlpLoadingScreen } from "../components/PlpLoadingScreen";

import appCss from "../styles.css?url";
import { getConvexClient, MISSING_CONVEX_URL_MESSAGE } from "../lib/convex";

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
          <Link
            to="/"
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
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
            className="inline-flex items-center justify-center rounded-md bg-primary px-4 py-2 text-sm font-medium text-primary-foreground transition-colors hover:bg-primary/90"
          >
            Try again
          </button>
          <a
            href="/"
            className="inline-flex items-center justify-center rounded-md border border-input bg-background px-4 py-2 text-sm font-medium text-foreground transition-colors hover:bg-accent"
          >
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
      { name: "viewport", content: "width=device-width, initial-scale=1" },
      { name: "theme-color", content: "#F8F7F4" },
      { title: "Pak Login Pak Team Splitter" },
      {
        name: "description",
        content:
          "Tool mabar Pak Login Pak untuk split team, atur mini league, input hasil match, dan copy pengumuman ke WhatsApp.",
      },
      { property: "og:title", content: "Pak Login Pak Team Splitter" },
      {
        property: "og:description",
        content:
          "Split team mabar, atur mini league, input hasil match, dan share hasil ke WhatsApp.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pak Login Pak Team Splitter" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Pak Login Pak Team Splitter" },
      {
        name: "twitter:description",
        content:
          "Split team mabar, atur mini league, input hasil match, dan share hasil ke WhatsApp.",
      },
      { name: "twitter:image", content: "/og-image.png" },
    ],
    links: [
      { rel: "stylesheet", href: appCss },
      { rel: "icon", type: "image/svg+xml", href: "/favicon.svg" },
      { rel: "icon", type: "image/png", sizes: "32x32", href: "/favicon-32.png" },
      { rel: "apple-touch-icon", href: "/apple-touch-icon.png" },
      { rel: "manifest", href: "/manifest.webmanifest" },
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
      <body>
        <ClerkProvider>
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
  // Detect path so the sign-up URL renders <SignUp /> instead of
  // <SignIn />. Both components run in the same auth-gated container
  // — only the visible Clerk card differs.
  const router = useRouter();
  const isSignUpPath = router.state.location.pathname.startsWith("/sign-up");

  // Detect Clerk's OAuth callback step ("/sign-up#/sso-callback" or
  // "/#/sso-callback") so we can paint our PLP-branded overlay instead
  // of Clerk's empty white card while the handshake completes. The
  // hash isn't reactive in TanStack Router (it lives outside the
  // router's location), so we listen to `hashchange` directly.
  const [hash, setHash] = useState<string>(() =>
    typeof window === "undefined" ? "" : window.location.hash,
  );
  useEffect(() => {
    if (typeof window === "undefined") return;
    const update = () => setHash(window.location.hash);
    window.addEventListener("hashchange", update);
    // Hash can also change without a hashchange event (Clerk pushes
    // history state directly during the OAuth flow). Poll a tiny bit
    // to catch those transitions — one tick per 200ms while the hash
    // is in the sso-callback state, otherwise idle.
    const t = setInterval(() => {
      if (window.location.hash !== hash) setHash(window.location.hash);
    }, 200);
    return () => {
      window.removeEventListener("hashchange", update);
      clearInterval(t);
    };
  }, [hash]);
  const isSsoCallback = hash.includes("sso-callback") || hash.includes("verify");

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

  return (
    <QueryClientProvider client={queryClient}>
      <ConvexProvider client={convex}>
        <Show when="signed-in">
          {/* User is logged in — show the app + UserButton in corner */}
          <div className="fixed top-3 right-3 z-50">
            <UserButton />
          </div>
          <Outlet />
        </Show>
        <Show when="signed-out">
          {/* Clerk's OAuth callback step shows an empty card with a tiny
              spinner — overlay our branded loading screen so the user
              sees "Pak Login Pak" instead. The Clerk component still
              mounts behind it so OAuth handshake completes. */}
          {isSsoCallback && (
            <PlpLoadingScreen message="Lagi nyiapin akun lu Pak..." />
          )}
          <main className="page-shell calm flex min-h-screen items-center justify-center">
            <div className="w-full max-w-md">
              <div className="mb-6 text-center">
                <p className="eyebrow">Pak Login Pak</p>
                <h1 className="hero-display-md mt-1">Team Splitter</h1>
                <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                  {isSignUpPath
                    ? "Daftar akun baru Pak. Pakai Google atau email."
                    : "Login dulu Pak buat akses tools. Belum punya akun? Daftar gratis."}
                </p>
              </div>
              {isSignUpPath ? (
                <SignUp routing="hash" signInUrl="/" />
              ) : (
                <SignIn routing="hash" signUpUrl="/sign-up" />
              )}
            </div>
          </main>
        </Show>
        <Toaster position="top-center" richColors />
      </ConvexProvider>
    </QueryClientProvider>
  );
}
