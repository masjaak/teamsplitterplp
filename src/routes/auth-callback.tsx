import { useEffect, useMemo, useRef, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useAuth } from "@clerk/tanstack-react-start";
import { useConvexAuth } from "convex/react";

import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import { captureRedirectTarget, getAuthCallbackDecision } from "@/lib/auth-view";
import { getConvexUrl } from "@/lib/convex";
import {
  getSupabaseMemberAuthEnvFromVite,
  isSupabaseDevMemberSelfEnabled,
} from "@/lib/plp-supabase-member-self";
import {
  useMemberProfileQuery,
  type MemberProfileQueryResult,
} from "@/lib/use-member-profile-query";

const CONVEX_AUTH_TIMEOUT_MS = 20000;

export const Route = createFileRoute("/auth-callback")({
  validateSearch: (search: Record<string, unknown>) => ({
    oauth: search.oauth === "failed" ? "failed" : undefined,
  }),
  head: () => ({
    meta: [{ title: "Nyiapin akun — Pak Login Pak" }],
  }),
  component: AuthCallback,
  errorComponent: AuthCallbackRouteError,
});

type Profile = MemberProfileQueryResult;

function isDebugAuthEnabled() {
  if (typeof window === "undefined") return false;
  return new URLSearchParams(window.location.search).get("debugAuth") === "1";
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
  const router = useRouter();
  const { oauth } = Route.useSearch();
  const { isLoaded: clerkLoaded, isSignedIn, userId } = useAuth();
  const { isLoading: convexLoading, isAuthenticated: convexAuthenticated } = useConvexAuth();
  const useSupabaseMemberSelf = isSupabaseDevMemberSelfEnabled(getSupabaseMemberAuthEnvFromVite());
  const debugAuth = isDebugAuthEnabled();
  const [clientMounted, setClientMounted] = useState(false);
  const [syncTimedOut, setSyncTimedOut] = useState(false);
  const [retryCount, setRetryCount] = useState<0 | 1>(0);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const attemptedDestination = useRef<string | null>(null);
  const retryAttempted = useRef(false);
  const redirectTo =
    typeof window === "undefined"
      ? null
      : captureRedirectTarget("/auth-callback", window.location.search);

  useEffect(() => {
    setClientMounted(true);
  }, []);

  const waitingForConvex =
    !useSupabaseMemberSelf && clientMounted && clerkLoaded && isSignedIn && !convexAuthenticated;
  useEffect(() => {
    if (!waitingForConvex) return;
    const timer = window.setTimeout(() => setSyncTimedOut(true), CONVEX_AUTH_TIMEOUT_MS);
    return () => window.clearTimeout(timer);
  }, [retryCount, waitingForConvex]);

  const profileReadReady =
    clerkLoaded &&
    isSignedIn &&
    Boolean(userId) &&
    (useSupabaseMemberSelf || (!convexLoading && convexAuthenticated));
  const profile = useMemberProfileQuery(userId ?? undefined, profileReadReady) as Profile;

  const profileState = profile === undefined ? "loading" : profile === null ? "null" : "object";
  const debugFields = useMemo(
    () => ({
      clerkLoaded,
      clerkSignedIn: Boolean(isSignedIn),
      hasClerkUserId: Boolean(userId),
      convexLoading: useSupabaseMemberSelf ? false : convexLoading,
      convexAuthenticated: useSupabaseMemberSelf || convexAuthenticated,
      profileBackend: useSupabaseMemberSelf ? "supabase_dev" : "convex",
      profileQueryState: profileState,
      profileHasData: Boolean(profile && typeof profile === "object"),
      redirectTarget: redirectTo,
      convexUrlHost: getConvexUrlHost(),
      clerkKeyMode: getClerkKeyMode(),
      retryCount,
      syncTimedOut,
    }),
    [
      clerkLoaded,
      convexAuthenticated,
      convexLoading,
      isSignedIn,
      profile,
      profileState,
      redirectTo,
      retryCount,
      syncTimedOut,
      useSupabaseMemberSelf,
      userId,
    ],
  );
  const decision = getAuthCallbackDecision({
    clientMounted,
    clerkLoaded,
    signedIn: isSignedIn,
    convexLoading: useSupabaseMemberSelf ? false : convexLoading,
    convexAuthenticated: useSupabaseMemberSelf || convexAuthenticated,
    syncTimedOut,
    retryCount,
    providerFailed: oauth === "failed",
    navigationFailed,
    profileState,
    redirectTo,
  });

  useEffect(() => {
    if (!debugAuth) return;
    console.info("[auth-callback-debug]", debugFields);
  }, [debugAuth, debugFields]);

  useEffect(() => {
    if (decision.state !== "redirecting" && decision.state !== "onboarding_required") return;
    if (attemptedDestination.current !== null) return;
    attemptedDestination.current = decision.to;
    void router
      .navigate({
        href: decision.to,
        replace: true,
      })
      .catch(() => setNavigationFailed(true));
  }, [decision, router]);

  const backToSignIn = () => {
    const target = redirectTo ? `?redirectTo=${encodeURIComponent(redirectTo)}` : "";
    void router.navigate({ href: `/sign-in${target}`, replace: true });
  };

  if (decision.state === "retry_available") {
    return (
      <CallbackError
        title="Login belum berhasil diselesaikan."
        description="Sesi akun sudah diterima, tetapi aplikasi belum berhasil menyambungkannya."
        primaryAction={{
          label: "Coba Lagi",
          run: () => {
            if (retryAttempted.current) return;
            retryAttempted.current = true;
            setSyncTimedOut(false);
            setRetryCount(1);
          },
        }}
        secondaryAction={{ label: "Kembali ke Halaman Login", run: backToSignIn }}
      >
        <AuthDebugPanel enabled={debugAuth} fields={debugFields} />
      </CallbackError>
    );
  }

  if (decision.state === "terminal_error") {
    const providerFailure = decision.reason === "provider_failure";
    return (
      <CallbackError
        title={
          providerFailure
            ? "Login melalui akun tersebut gagal."
            : "Login belum berhasil diselesaikan."
        }
        description={
          providerFailure
            ? "Coba ulangi login atau gunakan metode login lain."
            : "Sesi akun sudah diterima, tetapi aplikasi belum berhasil menyambungkannya."
        }
        primaryAction={{ label: "Kembali ke Halaman Login", run: backToSignIn }}
      >
        <AuthDebugPanel enabled={debugAuth} fields={debugFields} />
      </CallbackError>
    );
  }

  const loadingMessage =
    decision.state === "waiting_for_mount" || decision.state === "waiting_for_clerk"
      ? "Menyelesaikan login..."
      : decision.state === "waiting_for_convex"
        ? "Menghubungkan akun ke aplikasi PLP..."
        : "Memeriksa data member...";

  return (
    <>
      <PlpLoadingScreen message={loadingMessage} />
      <AuthDebugPanel enabled={debugAuth} fields={debugFields} />
    </>
  );
}

function AuthCallbackRouteError() {
  const router = useRouter();
  return (
    <CallbackError
      title="Login belum berhasil diselesaikan."
      description="Sesi akun sudah diterima, tetapi aplikasi belum berhasil menyambungkannya."
      primaryAction={{
        label: "Kembali ke Halaman Login",
        run: () => void router.navigate({ to: "/sign-in", replace: true }),
      }}
    />
  );
}

function CallbackError({
  title,
  description,
  primaryAction,
  secondaryAction,
  children,
}: {
  title: string;
  description: string;
  primaryAction: { label: string; run: () => void };
  secondaryAction?: { label: string; run: () => void };
  children?: React.ReactNode;
}) {
  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <div className="soft-card w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--ink)]">{title}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">{description}</p>
        <div className="mt-5 flex flex-col gap-3 sm:flex-row sm:justify-center">
          <button type="button" onClick={primaryAction.run} className="soft-button-primary">
            {primaryAction.label}
          </button>
          {secondaryAction && (
            <button type="button" onClick={secondaryAction.run} className="soft-button-secondary">
              {secondaryAction.label}
            </button>
          )}
        </div>
        {children}
      </div>
    </main>
  );
}

function AuthDebugPanel({
  enabled,
  fields,
}: {
  enabled: boolean;
  fields: Record<string, string | number | boolean | null>;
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
