import { useCallback, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { ArrowsClockwise } from "@phosphor-icons/react/ssr";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCompleteProfileMode } from "@/lib/complete-profile-mode";
import { DEFAULT_AUTHENTICATED_APP_ROUTE, resolveAuthenticatedAppRedirect } from "@/lib/auth-view";
import { OnboardingFlow } from "./OnboardingFlow";
import { getSafeRedirectTo } from "./helpers";

export function CompleteProfilePage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const submitOnboarding = useMutation(anyApi.profiles.submitOnboarding);
  const slowLoading = useSlowLoading(!isLoaded || !user);
  const redirectTo = getSafeRedirectTo();
  const attemptedDestination = useRef<string | null>(null);
  const [navigationFailed, setNavigationFailed] = useState(false);
  const navigateAfterOnboarding = useCallback(
    async (destination: string) => {
      if (attemptedDestination.current !== null) return;
      const safeDestination = resolveAuthenticatedAppRedirect(destination);
      attemptedDestination.current = safeDestination;
      try {
        await router.navigate({ href: safeDestination, replace: true });
      } catch {
        setNavigationFailed(true);
      }
    },
    [router],
  );
  const accountLabel = user?.primaryEmailAddress?.emailAddress ?? "akun ini";

  // The ACTUAL profiles-table check (not legacy member-database data).
  // Drives create-vs-update so an existing user never hits createProfile
  // (which the backend correctly rejects with "Profil sudah ada").
  const existingProfile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as
    | {
        displayName?: string;
        plpUsername?: string;
        discordUsername?: string | null;
        whatsappName?: string;
        ingameNickname?: string;
        ingameNicknameDisplay?: string | null;
        mobileLegendId?: string;
        mlbbServer?: string;
        mlbbId?: string;
        mlbbServerId?: string;
        mainRole?: string;
        secondaryRole?: string | null;
        currentRank?: string;
        currentRankStars?: number;
        usualPlayTime?: string;
        province?: string;
        cityOrRegency?: string;
        district?: string | null;
        alreadyJoinedCommunityGroup?: "yes" | "no";
        referralName?: string | null;
        reasonToJoin?: string;
        cultureConsent?: boolean;
        registrationMode?: string;
        allowNotifications?: boolean;
        notificationConsentAt?: number;
      }
    | null
    | undefined;

  if (navigationFailed) {
    return (
      <main className="plp-m-scope plp-m-auth">
        <section className="plp-m-feedback plp-m-feedback--error plp-m-auth-card" role="alert">
          <h1 className="plp-m-feedback-title">
            Profil tersimpan, tetapi halaman berikutnya belum berhasil dibuka.
          </h1>
          <button
            type="button"
            onClick={() => {
              const destination = attemptedDestination.current ?? DEFAULT_AUTHENTICATED_APP_ROUTE;
              attemptedDestination.current = null;
              setNavigationFailed(false);
              void navigateAfterOnboarding(destination);
            }}
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            Coba Lagi
          </button>
        </section>
      </main>
    );
  }

  if (!isLoaded || !user) {
    return slowLoading ? (
      <main className="plp-m-scope plp-m-auth">
        <div className="plp-m-feedback plp-m-feedback--warning plp-m-auth-card" role="alert">
          <p className="plp-m-feedback-title">Profil belum kebaca.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed"
          >
            Refresh halaman
          </button>
        </div>
      </main>
    ) : (
      <main className="plp-m-scope plp-m-auth" aria-busy="true">
        <p className="plp-m-body-secondary">Loading...</p>
      </main>
    );
  }

  const mode = getCompleteProfileMode(existingProfile);

  // Profile-table query still loading. Do not show the form or submit
  // until we know create vs update.
  if (mode === "loading") {
    return (
      <main className="plp-m-scope plp-m-auth" aria-busy="true">
        <p className="plp-m-body-secondary">Ngecek profil lu pak...</p>
      </main>
    );
  }

  // Profile already exists → UPDATE / recovery mode. Never createProfile.
  // Prefill from the existing profile (display casing first) so saving
  // also fixes a legacy lowercased nickname.
  if (mode === "update" && existingProfile) {
    const nickDisplay =
      existingProfile.ingameNicknameDisplay?.trim() || existingProfile.ingameNickname || "";
    return (
      <main className="plp-m-scope plp-m-onboarding">
        <OnboardingBrand />
        <div className="plp-m-onboarding-body">
          <div className="plp-m-onboarding-form">
            <header className="plp-m-intro">
              <h1 className="plp-m-page-title">Profil Lu Udah Ada</h1>
              <p className="plp-m-body-secondary">
                Cek lagi datanya, update kalau perlu, terus masuk dashboard pak.
              </p>
            </header>
            <div>
              <ProfileForm
                initial={{
                  displayName: existingProfile.displayName ?? "",
                  plpUsername: existingProfile.plpUsername ?? "",
                  discordUsername: existingProfile.discordUsername ?? "",
                  whatsappName: existingProfile.whatsappName ?? "",
                  ingameNickname: nickDisplay,
                  mobileLegendId: existingProfile.mobileLegendId ?? "",
                  mlbbServer: existingProfile.mlbbServer ?? "",
                  mlbbId: existingProfile.mlbbId ?? "",
                  mlbbServerId: existingProfile.mlbbServerId ?? "",
                  mainRole: existingProfile.mainRole ?? "",
                  secondaryRole: existingProfile.secondaryRole ?? "",
                  currentRank: existingProfile.currentRank ?? "",
                  currentRankStars: existingProfile.currentRankStars ?? undefined,
                  usualPlayTime: existingProfile.usualPlayTime ?? "",
                  province: existingProfile.province ?? "",
                  cityOrRegency: existingProfile.cityOrRegency ?? "",
                  district: existingProfile.district ?? "",
                  alreadyJoinedCommunityGroup: existingProfile.alreadyJoinedCommunityGroup ?? "no",
                  referralName: existingProfile.referralName ?? "",
                  reasonToJoin: existingProfile.reasonToJoin ?? "",
                  cultureConsent: existingProfile.cultureConsent ?? false,
                  registrationMode: (existingProfile.registrationMode as "solo" | "team") ?? "solo",
                  allowNotifications: existingProfile.allowNotifications ?? true,
                }}
                submitLabel="Simpan perubahan, masuk dashboard"
                submittingLabel="Menyimpan..."
                onSubmit={async (values) => {
                  const result = (await submitOnboarding({
                    clerkUserId: user.id,
                    displayName: values.displayName,
                    plpUsername: values.plpUsername || undefined,
                    discordUsername: values.discordUsername || undefined,
                    whatsappName: values.whatsappName,
                    ingameNickname: values.ingameNickname,
                    mobileLegendId: values.mobileLegendId,
                    mlbbServer: values.mlbbServer || undefined,
                    mlbbId: values.mlbbId,
                    mlbbServerId: values.mlbbServerId || undefined,
                    mainRole: values.mainRole,
                    secondaryRole: values.secondaryRole || undefined,
                    currentRank: values.currentRank,
                    currentRankStars: values.currentRankStars,
                    usualPlayTime: values.usualPlayTime,
                    province: values.province,
                    cityOrRegency: values.cityOrRegency,
                    district: values.district || undefined,
                    alreadyJoinedCommunityGroup: values.alreadyJoinedCommunityGroup,
                    referralName: values.referralName || undefined,
                    reasonToJoin: values.reasonToJoin,
                    cultureConsent: values.cultureConsent,
                    notificationConsent: values.notificationConsent,
                    registrationMode: values.registrationMode,
                    allowNotifications: values.allowNotifications,
                  })) as { profileUpdateStatus?: "pending" | null };
                  toast.success(
                    result.profileUpdateStatus === "pending"
                      ? "Perubahan profile lu sudah dikirim dan menunggu review admin."
                      : "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
                  );
                  await navigateAfterOnboarding(redirectTo);
                }}
              />
            </div>
          </div>
        </div>
      </main>
    );
  }

  // mode === "create": no profile yet, use member-link onboarding flow.
  return (
    <main className="plp-m-scope plp-m-onboarding">
      <OnboardingBrand />
      <div className="plp-m-onboarding-body">
        <div className="plp-m-onboarding-form">
          <header className="plp-m-intro">
            <h1 className="plp-m-page-title">Lengkapi Profil</h1>
            <p className="plp-m-body-secondary">
              Sekali isi, dipake terus buat semua tournament. Lu udah login sebagai{" "}
              <strong className="plp-m-auth-account">{accountLabel}</strong>.
            </p>
            <button
              type="button"
              onClick={() => signOut({ redirectUrl: "/sign-in" })}
              className="account-switch-button plp-m-btn plp-m-btn--tertiary"
            >
              <ArrowsClockwise size={20} aria-hidden />
              Bukan akun kamu? Ganti akun
            </button>
          </header>

          <div>
            <OnboardingFlow
              clerkUserId={user.id}
              email={user.primaryEmailAddress?.emailAddress ?? undefined}
              username={user.username ?? undefined}
              fullName={user.fullName ?? user.firstName ?? undefined}
              avatar={user.imageUrl || undefined}
              onCreateProfile={async (values) => {
                await submitOnboarding({
                  clerkUserId: user.id,
                  displayName: values.displayName,
                  plpUsername: values.plpUsername || undefined,
                  discordUsername: values.discordUsername || undefined,
                  whatsappName: values.whatsappName,
                  ingameNickname: values.ingameNickname,
                  mobileLegendId: values.mobileLegendId,
                  mlbbServer: values.mlbbServer || undefined,
                  mlbbId: values.mlbbId,
                  mlbbServerId: values.mlbbServerId || undefined,
                  mainRole: values.mainRole,
                  secondaryRole: values.secondaryRole || undefined,
                  currentRank: values.currentRank,
                  currentRankStars: values.currentRankStars,
                  usualPlayTime: values.usualPlayTime,
                  province: values.province,
                  cityOrRegency: values.cityOrRegency,
                  district: values.district || undefined,
                  alreadyJoinedCommunityGroup: values.alreadyJoinedCommunityGroup,
                  referralName: values.referralName || undefined,
                  reasonToJoin: values.reasonToJoin,
                  cultureConsent: values.cultureConsent,
                  notificationConsent: values.notificationConsent,
                  registrationMode: values.registrationMode,
                  allowNotifications: values.allowNotifications,
                  avatar: user.imageUrl || undefined,
                  maritalStatus: values.maritalStatus,
                  eligibilityAttested: values.eligibilityAttested,
                  hasChildren: values.hasChildren,
                  discoverySource: values.discoverySource,
                });
              }}
              redirectTo={redirectTo}
              navigateAfterOnboarding={navigateAfterOnboarding}
              onExit={() => void signOut({ redirectUrl: "/sign-in" })}
            />
          </div>
        </div>
      </div>
    </main>
  );
}

// Frameless extension: the V01.3 app header (logo + name, rule) without nav,
// since onboarding happens before the member shell is available.
export function OnboardingBrand() {
  return (
    <header className="plp-m-onboarding-brand">
      <img src="/plp-logo.png" alt="" width={32} height={32} />
      <span>Pak Login Pak</span>
    </header>
  );
}
