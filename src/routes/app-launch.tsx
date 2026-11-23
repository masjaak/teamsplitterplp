import { useEffect, useRef, useState } from "react";
import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";

import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import type { MemberStatusProfile } from "@/lib/member-status";
import {
  isSupabaseMemberRuntime,
  memberRecordToStatusProfile,
  readMemberProfile,
  type MemberRuntimeEnv,
} from "@/lib/plp-supabase-member-core";
import { resolveAppLaunchDecision, shouldAttemptLaunchRedirect } from "@/lib/pwa-launch";

const LAUNCH_SLOW_MS = 2500;
const LAUNCH_TIMEOUT_MS = 15000;

export const Route = createFileRoute("/app-launch")({
  validateSearch: (search: Record<string, unknown>) => ({
    source: search.source === "pwa" ? "pwa" : undefined,
    redirectTo: typeof search.redirectTo === "string" ? search.redirectTo : undefined,
  }),
  head: () => ({
    meta: [
      { title: "Pak Login Pak" },
      { name: "theme-color", content: "#F7F3EA" },
      { name: "apple-mobile-web-app-capable", content: "yes" },
      { name: "apple-mobile-web-app-status-bar-style", content: "default" },
    ],
  }),
  component: AppLaunch,
});

const memberEnv = import.meta.env as MemberRuntimeEnv;

function AppLaunch() {
  const { redirectTo } = Route.useSearch();
  return isSupabaseMemberRuntime(memberEnv) ? (
    <SupabaseAppLaunch redirectTo={redirectTo} />
  ) : (
    <ConvexAppLaunch redirectTo={redirectTo} />
  );
}

function ConvexAppLaunch({ redirectTo }: { redirectTo?: string }) {
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const profile = useConvexQuery(
    anyApi.profiles.getMyProfile,
    clerkLoaded && isSignedIn && userLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as MemberStatusProfile | null | undefined;

  return (
    <AppLaunchFlow
      clerkLoaded={clerkLoaded}
      signedIn={isSignedIn}
      userLoaded={userLoaded}
      hasUser={Boolean(user)}
      profile={profile}
      profileLoadFailed={false}
      requestedDestination={redirectTo}
    />
  );
}

function SupabaseAppLaunch({ redirectTo }: { redirectTo?: string }) {
  const { isLoaded: clerkLoaded, isSignedIn, userId, getToken } = useAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const profileQuery = useTanstackQuery({
    queryKey: ["plp", "supabase-member", "app-launch", userId],
    queryFn: () => {
      if (!userId) throw new Error("Clerk user identity missing.");
      return readMemberProfile(memberEnv, getToken, userId);
    },
    enabled: clerkLoaded && isSignedIn === true && userLoaded && Boolean(user && userId),
    retry: false,
    staleTime: 0,
  });
  const profile =
    profileQuery.data === undefined ? undefined : memberRecordToStatusProfile(profileQuery.data);

  return (
    <AppLaunchFlow
      clerkLoaded={clerkLoaded}
      signedIn={isSignedIn}
      userLoaded={userLoaded}
      hasUser={Boolean(user && userId)}
      profile={profile}
      profileLoadFailed={profileQuery.isError}
      requestedDestination={redirectTo}
      onRetry={() => void profileQuery.refetch()}
    />
  );
}

function AppLaunchFlow({
  clerkLoaded,
  signedIn,
  userLoaded,
  hasUser,
  profile,
  profileLoadFailed,
  requestedDestination,
  onRetry,
}: {
  clerkLoaded: boolean;
  signedIn: boolean | undefined;
  userLoaded: boolean;
  hasUser: boolean;
  profile: MemberStatusProfile | null | undefined;
  profileLoadFailed: boolean;
  requestedDestination?: string;
  onRetry?: () => void;
}) {
  const router = useRouter();
  const [clientMounted, setClientMounted] = useState(false);
  const [slowElapsed, setSlowElapsed] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const [retryCycle, setRetryCycle] = useState(0);
  const attemptedDestination = useRef<string | null>(null);

  useEffect(() => {
    setClientMounted(true);
  }, []);

  useEffect(() => {
    const slow = window.setTimeout(() => setSlowElapsed(true), LAUNCH_SLOW_MS);
    const timeout = window.setTimeout(() => setTimedOut(true), LAUNCH_TIMEOUT_MS);
    return () => {
      window.clearTimeout(slow);
      window.clearTimeout(timeout);
    };
  }, [retryCycle]);

  const launchState = resolveAppLaunchDecision({
    clientMounted,
    clerkLoaded,
    signedIn,
    userLoaded,
    hasUser,
    profile,
    requestedDestination,
    timedOut,
    navigationFailed,
    profileLoadFailed,
  });

  useEffect(() => {
    if (launchState.status !== "redirecting") return;
    if (!shouldAttemptLaunchRedirect(attemptedDestination.current, launchState.to)) return;
    attemptedDestination.current = launchState.to;
    void router
      .navigate({
        href: launchState.to,
        replace: true,
      })
      .catch(() => setNavigationFailed(true));
  }, [launchState, router]);

  if (launchState.status === "terminal_error") {
    return (
      <main className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--surface-frame)] px-4">
        <section className="soft-card w-full max-w-md p-7 text-center shadow-xl">
          <h1 className="text-lg font-bold text-[var(--ink)]">Aplikasi belum berhasil dibuka.</h1>
          <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Coba lagi atau buka halaman utama Pak Login Pak.
          </p>
          <div className="mt-6 flex flex-col gap-3 sm:flex-row sm:justify-center">
            <button
              type="button"
              onClick={() => {
                attemptedDestination.current = null;
                setSlowElapsed(false);
                setTimedOut(false);
                setNavigationFailed(false);
                setRetryCycle((cycle) => cycle + 1);
                onRetry?.();
              }}
              className="soft-button-primary"
            >
              Coba Lagi
            </button>
            <button
              type="button"
              onClick={() => void router.navigate({ to: "/", replace: true })}
              className="soft-button-secondary"
            >
              Buka Halaman Utama
            </button>
          </div>
        </section>
      </main>
    );
  }

  return (
    <PlpLoadingScreen
      title={slowElapsed ? "Aplikasi masih disiapkan..." : "Menyiapkan aplikasi PLP..."}
      message="Tunggu sebentar, Pak. Kami sedang membuka halaman yang tepat."
    />
  );
}
