import {
  SignIn,
  SignUp,
  TaskChooseOrganization,
  TaskResetPassword,
  TaskSetupMFA,
  useSession,
} from "@clerk/tanstack-react-start";
import { Link, useRouter } from "@tanstack/react-router";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { PlpLoadingScreen } from "../PlpLoadingScreen";
import { PushSubscriptionLifecycle } from "../PushSubscriptionLifecycle";
import { ClerkIdentifierInputPatch } from "../auth/ClerkIdentifierInputPatch";
import { PasswordRecovery } from "../auth/PasswordRecovery";
import { resolveSessionGateState } from "@/lib/auth-session-lifecycle";
import { InternalNavigationErrorScreen } from "./MemberAccessScreens";

// Strip Clerk's prebuilt chrome so its form blends into our branded card.
const AUTH_CARD_APPEARANCE = {
  elements: {
    rootBox: "w-full",
    cardBox: "w-full border-0 shadow-none",
    card: "w-full border-0 bg-transparent p-0 shadow-none",
    header: "hidden",
  },
} as const;

export function AuthPage({
  authView,
  routing,
  path,
  signInRedirect,
  signUpRedirect,
  isSsoCallback,
  initiallySignedIn,
}: {
  authView: "sign-in" | "sign-up";
  routing: "path";
  path: "/sign-in" | "/sign-up";
  signInRedirect: string;
  signUpRedirect: string;
  isSsoCallback: boolean;
  initiallySignedIn: boolean;
}) {
  const [showPasswordRecovery, setShowPasswordRecovery] = useState(false);
  const initiallyActive = useRef(initiallySignedIn).current;

  useEffect(() => {
    if (authView !== "sign-in") setShowPasswordRecovery(false);
  }, [authView]);

  if (initiallyActive) return <ExistingSessionRedirect destination={signInRedirect} />;

  return (
    <>
      {isSsoCallback && <PlpLoadingScreen message="Lagi nyiapin akun lu Pak..." />}
      <main className="auth-shell page-shell calm flex min-h-screen items-center justify-center px-4 py-10">
        {!showPasswordRecovery && <ClerkIdentifierInputPatch />}
        <div className="w-full max-w-md">
          <div className="soft-card flex flex-col items-center px-5 py-7 sm:px-7">
            <img
              src="/plp-logo.png"
              alt="Pak Login Pak"
              className="h-16 w-16 rounded-2xl object-contain"
              loading="eager"
              onError={(event) => {
                const image = event.currentTarget as HTMLImageElement;
                if (!image.src.endsWith("/apple-touch-icon-v3.png")) {
                  image.src = "/apple-touch-icon-v3.png";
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
                showPasswordRecovery ? (
                  <PasswordRecovery
                    redirectUrl={signInRedirect}
                    onBackToSignIn={() => setShowPasswordRecovery(false)}
                  />
                ) : (
                  <>
                    <SignIn
                      routing={routing}
                      path={path}
                      signUpUrl="/sign-up"
                      fallbackRedirectUrl={signInRedirect}
                      appearance={AUTH_CARD_APPEARANCE}
                    />
                    <button
                      type="button"
                      onClick={() => setShowPasswordRecovery(true)}
                      className="mt-3 min-h-11 w-full text-sm font-medium underline"
                    >
                      Lupa Password?
                    </button>
                  </>
                )
              ) : (
                <SignUp
                  routing={routing}
                  path={path}
                  signInUrl="/sign-in"
                  fallbackRedirectUrl={signUpRedirect}
                  appearance={AUTH_CARD_APPEARANCE}
                />
              )}
            </div>
          </div>
        </div>
      </main>
    </>
  );
}

export function ExistingSessionRedirect({ destination }: { destination: string }) {
  const router = useRouter();
  const attemptedDestination = useRef<string | null>(null);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const [retryCycle, setRetryCycle] = useState(0);

  useEffect(() => {
    if (attemptedDestination.current !== null) return;
    attemptedDestination.current = destination;
    void router
      .navigate({ href: destination, replace: true })
      .catch(() => setNavigationFailed(true));
  }, [destination, retryCycle, router]);

  if (navigationFailed) {
    return (
      <InternalNavigationErrorScreen
        onRetry={() => {
          attemptedDestination.current = null;
          setNavigationFailed(false);
          setRetryCycle((cycle) => cycle + 1);
        }}
      />
    );
  }

  return <PlpLoadingScreen message="Ngecek profil lu Pak..." />;
}

export function PendingSessionGate({ children }: { children: ReactNode }) {
  const { isLoaded, session } = useSession();
  const task = session?.currentTask?.key;
  const state = resolveSessionGateState({
    clerkLoaded: isLoaded,
    sessionStatus: session?.status ?? (isLoaded ? null : undefined),
    task,
  });

  if (state.state === "waiting_for_clerk" || state.state === "signed_out") {
    return <PlpLoadingScreen message="Menyelesaikan sesi login..." />;
  }
  if (state.state === "session_ready") {
    return <PushSubscriptionLifecycle>{children}</PushSubscriptionLifecycle>;
  }
  if (state.state === "session_task_pending" && state.task !== "unknown") {
    return (
      <main className="auth-shell page-shell calm flex min-h-screen items-center justify-center px-4 py-10">
        <div className="w-full max-w-md">
          {state.task === "reset-password" ? (
            <TaskResetPassword
              redirectUrlComplete="/auth-callback"
              appearance={AUTH_CARD_APPEARANCE}
            />
          ) : state.task === "setup-mfa" ? (
            <TaskSetupMFA redirectUrlComplete="/auth-callback" appearance={AUTH_CARD_APPEARANCE} />
          ) : (
            <TaskChooseOrganization
              redirectUrlComplete="/auth-callback"
              appearance={AUTH_CARD_APPEARANCE}
            />
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
      <section className="soft-card w-full max-w-md p-6 text-center">
        <h1 className="text-lg font-semibold text-[var(--ink)]">Sesi login perlu diselesaikan.</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Lanjutkan langkah keamanan Clerk sebelum membuka aplikasi.
        </p>
        <Link to="/sign-in" className="soft-button-primary mt-5 inline-flex justify-center">
          Lanjutkan Login
        </Link>
      </section>
    </main>
  );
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
