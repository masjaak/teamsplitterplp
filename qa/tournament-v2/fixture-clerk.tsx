/* eslint-disable react-refresh/only-export-components -- Offline Clerk alias intentionally exports hooks and provider components from one adapter module. */
import type { ReactNode } from "react";

function isFixtureSignedIn() {
  if (typeof window === "undefined") return true;
  return !["/app-launch", "/sign-in", "/sign-up", "/complete-profile"].includes(
    window.location.pathname,
  );
}

export function useUser() {
  const isSignedIn = isFixtureSignedIn();
  return {
    isLoaded: true,
    isSignedIn,
    user: isSignedIn
      ? { id: "fixture-member", fullName: "PLP QA Operator", imageUrl: "", firstName: "QA" }
      : null,
  };
}
export function useClerk() {
  return { openSignIn: () => undefined, signOut: () => Promise.resolve() };
}
export function useAuth() {
  const isSignedIn = isFixtureSignedIn();
  return {
    isLoaded: true,
    isSignedIn,
    userId: isSignedIn ? "fixture-member" : null,
    getToken: () => Promise.resolve(null),
  };
}

export function ClerkProvider({ children }: { children: ReactNode }) {
  return children;
}

export function ClerkLoaded({ children }: { children: ReactNode }) {
  return children;
}

export function Show({
  when,
  children,
}: {
  when: "signed-in" | "signed-out";
  children: ReactNode;
  treatPendingAsSignedOut?: boolean;
}) {
  const { isSignedIn } = useAuth();
  return (when === "signed-in") === isSignedIn ? children : null;
}

export function useSession() {
  return { isLoaded: true, session: { status: "active", currentTask: null } };
}

export function useSignIn() {
  return { signIn: {}, fetchStatus: "idle" };
}

export function SignIn() {
  return <div data-offline-auth-fixture="sign-in" />;
}

export function SignUp() {
  return <div data-offline-auth-fixture="sign-up" />;
}

export function TaskChooseOrganization() {
  return <div data-offline-auth-fixture="organization-task" />;
}

export function TaskResetPassword() {
  return <div data-offline-auth-fixture="password-task" />;
}

export function TaskSetupMFA() {
  return <div data-offline-auth-fixture="mfa-task" />;
}
