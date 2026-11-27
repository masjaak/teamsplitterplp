// Auth/onboarding screens (frameless extensions). Lazy so the main harness
// (5199, no Clerk form stubs) never evaluates AuthFlowComponents unless visited;
// render them with `npx vite --config qa/member-redesign/vite.auth.config.ts` (5198).
import { lazy } from "react";
import type { Screen } from "../main";

const AuthSignIn = lazy(async () => {
  const { AuthPage } = await import("@/components/root/AuthFlowComponents");
  const view = location.search.includes("path=/sign-up") ? "sign-up" : "sign-in";
  return {
    default: () => (
      <AuthPage
        authView={view}
        routing="path"
        path={view === "sign-in" ? "/sign-in" : "/sign-up"}
        signInRedirect="/auth-callback"
        signUpRedirect="/auth-callback"
        isSsoCallback={false}
        initiallySignedIn={false}
      />
    ),
  };
});
const CompleteProfile = lazy(async () => ({
  default: (await import("@/features/onboarding/CompleteProfilePage")).CompleteProfilePage,
}));
const CallbackError = lazy(async () => {
  const { Route } = await import("@/routes/auth-callback");
  return { default: Route.options.errorComponent as () => JSX.Element };
});
const Loading = lazy(async () => {
  const { PlpLoadingScreen } = await import("@/components/PlpLoadingScreen");
  return { default: () => <PlpLoadingScreen message="Menyelesaikan sesi login..." /> };
});

const SessionEnded = lazy(async () => {
  const { PendingSessionGate } = await import("@/components/root/AuthFlowComponents");
  return { default: () => <PendingSessionGate>{null}</PendingSessionGate> };
});

const onboardingStates = [
  "onboarding",
  "onboarding-found",
  "onboarding-claim",
  "verified",
  "loading",
];
export const screens: Screen[] = [
  { path: "/sign-in", component: AuthSignIn, bare: true, states: ["verified"] },
  { path: "/sign-up", component: AuthSignIn, bare: true, states: ["verified"] },
  { path: "/complete-profile", component: CompleteProfile, bare: true, states: onboardingStates },
  { path: "/auth-callback", component: CallbackError, bare: true, label: "/auth-callback (error)" },
  {
    path: "/session-ended",
    component: SessionEnded,
    bare: true,
    states: ["expired"],
    label: "Session ended (Clerk status expired)",
  },
  { path: "/app-launch", component: Loading, bare: true, label: "/app-launch (loading)" },
];
