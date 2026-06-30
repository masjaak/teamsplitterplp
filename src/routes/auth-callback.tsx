import { useEffect, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@clerk/tanstack-react-start";
import { useConvexAuth, useQuery } from "convex/react";
import { anyApi } from "convex/server";

import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import { captureRedirectTarget, getAuthCallbackDecision } from "@/lib/auth-view";

const CONVEX_AUTH_RETRY_KEY = "plp-convex-auth-callback-retried";

export const Route = createFileRoute("/auth-callback")({
  head: () => ({
    meta: [{ title: "Nyiapin akun — Pak Login Pak" }],
  }),
  component: AuthCallback,
});

type Profile =
  | {
      _id: string;
      clerkUserId: string;
      whatsappName: string;
      ingameNickname: string;
      registrationMode: string;
    }
  | null
  | undefined;

function AuthCallback() {
  const { isLoaded: clerkLoaded, isSignedIn, userId } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const redirectTo =
    typeof window === "undefined"
      ? null
      : captureRedirectTarget("/auth-callback", window.location.search);

  // Grace period to prevent showing "database session unreadable" error prematurely.
  // Convex authentication can lag behind Clerk after OAuth redirects, especially on
  // production custom domains while the JWT template handshake settles.
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const [retryAvailable, setRetryAvailable] = useState(() => {
    if (typeof window === "undefined") return true;
    return window.sessionStorage.getItem(CONVEX_AUTH_RETRY_KEY) !== "1";
  });
  useEffect(() => {
    if (clerkLoaded && isSignedIn && !convexLoading && !convexAuthenticated) {
      const t = setTimeout(() => setAuthTimedOut(true), 20000);
      return () => clearTimeout(t);
    } else {
      setAuthTimedOut(false);
    }
  }, [clerkLoaded, isSignedIn, convexLoading, convexAuthenticated]);

  useEffect(() => {
    if (!convexAuthenticated) return;
    try {
      window.sessionStorage.removeItem(CONVEX_AUTH_RETRY_KEY);
    } catch {
      // Best effort only; auth state is already healthy.
    }
  }, [convexAuthenticated]);

  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    clerkLoaded && isSignedIn && userId && !convexLoading && convexAuthenticated
      ? { clerkUserId: userId }
      : "skip",
  ) as Profile;

  const profileState = profile === undefined ? "loading" : profile === null ? "null" : "object";
  const decision = getAuthCallbackDecision({
    clerkLoaded,
    signedIn: Boolean(isSignedIn),
    convexLoading,
    convexAuthenticated,
    convexAuthTimedOut: authTimedOut,
    convexAuthRetryAvailable: retryAvailable,
    profileState,
    redirectTo,
  });

  useEffect(() => {
    if (decision.state !== "redirect") return;
    window.location.replace(decision.to);
  }, [decision]);

  useEffect(() => {
    if (decision.state !== "convex-auth-retry") return;
    try {
      window.sessionStorage.setItem(CONVEX_AUTH_RETRY_KEY, "1");
    } catch {
      // If storage is blocked, still do the one recovery navigation.
    }
    setRetryAvailable(false);
    window.location.replace(window.location.href);
  }, [decision]);

  if (decision.state === "convex-auth-error") {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
        <div className="soft-card w-full max-w-md p-6 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">Login udah masuk, pak.</p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Tapi sesi database belum kebaca setelah dicoba ulang otomatis. Ini biasanya berarti
            konfigurasi Clerk production dan Convex production belum cocok.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 soft-button-primary"
          >
            Refresh ulang
          </button>
        </div>
      </main>
    );
  }

  return (
    <PlpLoadingScreen
      message={
        decision.state === "redirect"
          ? "Mengarahkan..."
          : "Nyiapin akun lu dulu, pak... Sebentar, lagi nyambungin login."
      }
    />
  );
}
