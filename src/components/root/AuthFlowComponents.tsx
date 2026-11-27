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

// Strip Clerk's prebuilt chrome so its form blends into our card, and map
// Clerk's theme variables onto the member V01.3 tokens. The `plp-clerk-*`
// element classes are styled in src/styles/member/auth-onboarding.css.
export const AUTH_CARD_APPEARANCE = {
  variables: {
    colorPrimary: "#171815",
    colorText: "#171815",
    colorTextSecondary: "#55564f",
    colorBackground: "#fdfcf9",
    colorInputBackground: "#fdfcf9",
    colorInputText: "#171815",
    colorDanger: "#9d362a",
    colorNeutral: "#171815",
    fontFamily: '"PLP Member Interface", "DM Sans", system-ui, sans-serif',
    fontSize: "16px",
    borderRadius: "6px",
  },
  elements: {
    rootBox: "w-full",
    cardBox: "w-full border-0 shadow-none",
    card: "w-full border-0 bg-transparent p-0 shadow-none",
    header: "hidden",
    formButtonPrimary: "plp-clerk-primary",
    socialButtonsBlockButton: "plp-clerk-social",
    formFieldInput: "plp-clerk-input",
    formFieldLabel: "plp-clerk-label",
    footerActionLink: "plp-clerk-link",
    dividerLine: "plp-clerk-divider",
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
      <main className="auth-shell plp-m-scope plp-m-auth">
        {!showPasswordRecovery && <ClerkIdentifierInputPatch />}
        <div className="plp-m-auth-frame">
          <div className="plp-m-auth-card">
            <img
              src="/plp-logo.png"
              alt="Pak Login Pak"
              width={48}
              height={48}
              className="plp-m-auth-logo"
              loading="eager"
              onError={(event) => {
                const image = event.currentTarget as HTMLImageElement;
                if (!image.src.endsWith("/apple-touch-icon-v3.png")) {
                  image.src = "/apple-touch-icon-v3.png";
                }
              }}
            />
            <h1 className="plp-m-page-title">
              {authView === "sign-in" ? "Masuk PakLoginPak" : "Daftar dulu Pak"}
            </h1>
            <p className="plp-m-body-secondary">
              {authView === "sign-in"
                ? "Pakai email atau username yang udah lu daftarin."
                : "Biar data mabar, jadwal match, & notif turney lu aman."}
            </p>

            <div className="plp-m-auth-clerk">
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
                      className="plp-m-btn plp-m-btn--tertiary plp-m-auth-forgot"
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
      <main className="auth-shell plp-m-scope plp-m-auth">
        <div className="plp-m-auth-card">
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

  const ended = state.state === "session_ended";
  return (
    <main className="plp-m-scope plp-m-auth">
      <section className="plp-m-auth-card" role="alert">
        <h1 className="plp-m-section-title">
          {ended ? "Sesimu berakhir." : "Sesi login perlu diselesaikan."}
        </h1>
        <p className="plp-m-body-secondary">
          {ended
            ? "Masuk kembali untuk membuka informasi akun dan partisipasimu."
            : "Lanjutkan langkah keamanan Clerk sebelum membuka aplikasi."}
        </p>
        <Link to="/sign-in" className="plp-m-btn">
          {ended ? "Masuk kembali" : "Lanjutkan Login"}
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
