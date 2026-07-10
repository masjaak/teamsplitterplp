import { useEffect, useRef, useState } from "react";
import { createFileRoute } from "@tanstack/react-router";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";

import { canAccessMemberFeature, getCanonicalMemberStatus } from "@/lib/member-status";

const LAUNCH_TIMEOUT_MS = 15000;

export const Route = createFileRoute("/app-launch")({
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

type LaunchState =
  | { status: "loading_clerk" }
  | { status: "loading_profile" }
  | { status: "error"; message: string }
  | { status: "redirect"; to: string };

function AppLaunch() {
  const { isLoaded: clerkLoaded, isSignedIn } = useAuth();
  const { user, isLoaded: userLoaded } = useUser();
  const [launchState, setLaunchState] = useState<LaunchState>({ status: "loading_clerk" });
  const [timedOut, setTimedOut] = useState(false);
  const [logoSrc, setLogoSrc] = useState("/plp-logo.png");
  const redirectRef = useRef(false);

  useEffect(() => {
    const t = setTimeout(() => setTimedOut(true), LAUNCH_TIMEOUT_MS);
    return () => clearTimeout(t);
  }, []);

  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    clerkLoaded && isSignedIn && userLoaded && user
      ? { clerkUserId: user.id }
      : "skip",
  );

  useEffect(() => {
    if (redirectRef.current) return;
    if (!clerkLoaded) {
      setLaunchState({ status: "loading_clerk" });
      return;
    }
    if (!isSignedIn) {
      redirectRef.current = true;
      setLaunchState({ status: "redirect", to: "/sign-in?redirectTo=/home" });
      return;
    }
    if (!userLoaded || !user) {
      setLaunchState({ status: "loading_clerk" });
      return;
    }
    if (profile === undefined) {
      setLaunchState({ status: "loading_profile" });
      return;
    }
    if (profile === null) {
      redirectRef.current = true;
      setLaunchState({ status: "redirect", to: "/complete-profile" });
      return;
    }
    const memberStatus = getCanonicalMemberStatus(profile);
    if (canAccessMemberFeature(profile)) {
      redirectRef.current = true;
      setLaunchState({ status: "redirect", to: "/home" });
      return;
    }
    switch (memberStatus) {
      case "needs_update":
        redirectRef.current = true;
        setLaunchState({ status: "redirect", to: "/profile" });
        break;
      case "needs_review":
        redirectRef.current = true;
        setLaunchState({ status: "redirect", to: "/complete-profile" });
        break;
      default:
        redirectRef.current = true;
        setLaunchState({ status: "redirect", to: "/profile" });
        break;
    }
  }, [clerkLoaded, isSignedIn, userLoaded, user, profile]);

  useEffect(() => {
    if (launchState.status !== "redirect") return;
    window.location.replace(launchState.to);
  }, [launchState]);

  if (timedOut) {
    return (
      <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 bg-[var(--surface-frame)] px-6 text-center">
        <div className="flex flex-col items-center gap-5">
          <img
            src={logoSrc}
            alt="Pak Login Pak"
            onError={() => setLogoSrc("/apple-touch-icon-v3.png")}
            className="block h-24 w-24 rounded-full object-cover shadow-2xl"
          />
          <div>
            <h1 className="text-xl font-bold text-[var(--ink)]">
              Profil lu belum berhasil dimuat.
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Coba lagi atau hubungi admin kalau masih begini terus.
            </p>
          </div>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="soft-button-primary"
          >
            Coba lagi
          </button>
        </div>
      </div>
    );
  }

  if (launchState.status === "redirect") {
    return (
      <div className="fixed inset-0 z-[70] flex items-center justify-center bg-[var(--surface-frame)]">
        <div className="flex flex-col items-center gap-6 px-6 text-center">
          <img
            src={logoSrc}
            alt="Pak Login Pak"
            onError={() => setLogoSrc("/apple-touch-icon-v3.png")}
            className="block h-20 w-20 rounded-full object-cover shadow-2xl"
          />
          <p className="text-sm font-medium text-[var(--ink-secondary)]">
            Sebentar ya, pak.
          </p>
        </div>
      </div>
    );
  }

  return (
    <div className="fixed inset-0 z-[70] flex flex-col items-center justify-center gap-6 bg-[var(--surface-frame)] px-6 text-center">
      <div className="flex flex-col items-center gap-6">
        <img
          src={logoSrc}
          alt="Pak Login Pak"
          onError={() => setLogoSrc("/apple-touch-icon-v3.png")}
          className="block h-24 w-24 rounded-full object-cover shadow-2xl"
        />
        <div className="flex flex-col items-center gap-1">
          <h1 className="text-lg font-bold text-[var(--ink)]">
            Sedang menampilkan profil lu...
          </h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            Sebentar ya, pak.
          </p>
        </div>
      </div>
    </div>
  );
}
