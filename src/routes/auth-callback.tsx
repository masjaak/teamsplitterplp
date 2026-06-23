import { useEffect } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAuth } from "@clerk/tanstack-react-start";
import { useConvexAuth, useQuery } from "convex/react";
import { anyApi } from "convex/server";

import { PlpLoadingScreen } from "@/components/PlpLoadingScreen";
import { captureRedirectTarget, getAuthCallbackDecision } from "@/lib/auth-view";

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
    profileState,
    redirectTo,
  });

  useEffect(() => {
    if (decision.state !== "redirect") return;
    window.location.replace(decision.to);
  }, [decision]);

  if (decision.state === "convex-auth-error") {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
        <div className="soft-card w-full max-w-md p-6 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">Login udah masuk, pak.</p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Tapi sesi database belum kebaca. Coba refresh sekali.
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
