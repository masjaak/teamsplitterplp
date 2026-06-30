import { useEffect, useMemo, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@clerk/tanstack-react-start";
import { useConvexAuth, useQuery } from "convex/react";
import { anyApi } from "convex/server";

import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import { captureRedirectTarget, getAuthCallbackDecision } from "@/lib/auth-view";
import { getConvexUrl } from "@/lib/convex";

const CONVEX_AUTH_RETRY_KEY = "plp-convex-auth-callback-retried";
const CONVEX_APPLICATION_ID = "convex";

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

type JwtClaimDebug = {
  tokenGenerated: boolean;
  tokenError: string | null;
  iss: string | null;
  aud: string | null;
  hasSub: boolean;
  hasExp: boolean;
  audMatchesApplicationId: boolean | null;
};

const initialJwtClaimDebug: JwtClaimDebug = {
  tokenGenerated: false,
  tokenError: null,
  iss: null,
  aud: null,
  hasSub: false,
  hasExp: false,
  audMatchesApplicationId: null,
};

function isDebugAuthEnabled() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debugAuth") === "1";
}

function decodeJwtPayload(token: string): Record<string, unknown> {
  const [, payload] = token.split(".");
  if (!payload) throw new Error("JWT payload missing");
  const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
  const padded = normalized.padEnd(Math.ceil(normalized.length / 4) * 4, "=");
  return JSON.parse(window.atob(padded)) as Record<string, unknown>;
}

function summarizeError(error: unknown) {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "Unknown token error";
}

function getConvexUrlHost() {
  const url = getConvexUrl();
  if (!url) return null;
  try {
    return new URL(url).host;
  } catch {
    return "invalid";
  }
}

function getClerkKeyMode() {
  const key = import.meta.env.VITE_CLERK_PUBLISHABLE_KEY as string | undefined;
  if (key?.startsWith("pk_live_")) return "live";
  if (key?.startsWith("pk_test_")) return "test";
  return "unknown";
}

function AuthCallback() {
  const { isLoaded: clerkLoaded, isSignedIn, userId, getToken } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const debugAuth = isDebugAuthEnabled();
  const [jwtClaimDebug, setJwtClaimDebug] = useState<JwtClaimDebug>(initialJwtClaimDebug);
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
  const debugFields = useMemo(
    () => ({
      clerkLoaded,
      clerkSignedIn: Boolean(isSignedIn),
      hasClerkUserId: Boolean(userId),
      convexLoading,
      convexAuthenticated,
      profileQueryState: profileState,
      profileHasData: Boolean(profile && typeof profile === "object"),
      profileErrorName: null,
      profileErrorMessage: null,
      redirectTarget: redirectTo,
      convexUrlHost: getConvexUrlHost(),
      clerkKeyMode: getClerkKeyMode(),
      tokenGenerated: jwtClaimDebug.tokenGenerated,
      tokenError: jwtClaimDebug.tokenError,
      iss: jwtClaimDebug.iss,
      aud: jwtClaimDebug.aud,
      hasSub: jwtClaimDebug.hasSub,
      hasExp: jwtClaimDebug.hasExp,
      audMatchesApplicationId: jwtClaimDebug.audMatchesApplicationId,
    }),
    [
      clerkLoaded,
      convexAuthenticated,
      convexLoading,
      isSignedIn,
      jwtClaimDebug.aud,
      jwtClaimDebug.audMatchesApplicationId,
      jwtClaimDebug.hasExp,
      jwtClaimDebug.hasSub,
      jwtClaimDebug.iss,
      jwtClaimDebug.tokenError,
      jwtClaimDebug.tokenGenerated,
      profile,
      profileState,
      redirectTo,
      userId,
    ],
  );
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
    if (!debugAuth || !clerkLoaded || !isSignedIn) return;
    let cancelled = false;
    getToken({ template: CONVEX_APPLICATION_ID })
      .then((token) => {
        if (cancelled) return;
        if (!token) {
          setJwtClaimDebug({
            ...initialJwtClaimDebug,
            tokenError: "Clerk returned no token for template convex",
          });
          return;
        }
        const claims = decodeJwtPayload(token);
        const aud = claims.aud;
        setJwtClaimDebug({
          tokenGenerated: true,
          tokenError: null,
          iss: typeof claims.iss === "string" ? claims.iss : null,
          aud: typeof aud === "string" ? aud : Array.isArray(aud) ? aud.join(",") : null,
          hasSub: typeof claims.sub === "string" && claims.sub.length > 0,
          hasExp: typeof claims.exp === "number",
          audMatchesApplicationId:
            typeof aud === "string"
              ? aud === CONVEX_APPLICATION_ID
              : Array.isArray(aud)
                ? aud.includes(CONVEX_APPLICATION_ID)
                : false,
        });
      })
      .catch((error: unknown) => {
        if (cancelled) return;
        setJwtClaimDebug({
          ...initialJwtClaimDebug,
          tokenError: summarizeError(error),
        });
      });
    return () => {
      cancelled = true;
    };
  }, [debugAuth, clerkLoaded, getToken, isSignedIn]);

  useEffect(() => {
    if (!debugAuth) return;
    console.info("[auth-callback-debug]", debugFields);
  }, [debugAuth, debugFields]);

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
          <AuthDebugPanel enabled={debugAuth} fields={debugFields} />
        </div>
      </main>
    );
  }

  return (
    <>
      <PlpLoadingScreen
        message={
          decision.state === "redirect"
            ? "Mengarahkan..."
            : "Nyiapin akun lu dulu, pak... Sebentar, lagi nyambungin login."
        }
      />
      <AuthDebugPanel enabled={debugAuth} fields={debugFields} />
    </>
  );
}

function AuthDebugPanel({
  enabled,
  fields,
}: {
  enabled: boolean;
  fields: Record<string, string | boolean | null>;
}) {
  if (!enabled) return null;
  return (
    <section className="fixed inset-x-4 bottom-4 z-[80] mx-auto max-h-[45vh] max-w-2xl overflow-auto rounded-lg border border-border bg-card/95 p-4 text-left text-xs shadow-xl backdrop-blur">
      <h2 className="mb-3 text-sm font-semibold text-[var(--ink)]">Auth Debug</h2>
      <dl className="grid grid-cols-[minmax(130px,0.45fr)_1fr] gap-x-3 gap-y-1">
        {Object.entries(fields).map(([key, value]) => (
          <div key={key} className="contents">
            <dt className="font-medium text-[var(--ink-secondary)]">{key}</dt>
            <dd className="break-all font-mono text-[var(--ink)]">{String(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
