import { useCallback, useRef, useState } from "react";
import { useRouter } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useAuth, useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { RefreshCw } from "lucide-react";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCompleteProfileMode } from "@/lib/complete-profile-mode";
import { DEFAULT_AUTHENTICATED_APP_ROUTE, resolveAuthenticatedAppRedirect } from "@/lib/auth-view";
import { OnboardingFlow } from "./OnboardingFlow";
import { getSafeRedirectTo } from "./helpers";
import { useMemberProfileQuery } from "@/lib/use-member-profile-query";
import {
  createMemberProfileInSupabaseDev,
  getSupabaseMemberAuthEnvFromVite,
  isSupabaseDevProfileCreateEnabled,
} from "@/lib/plp-supabase-member-self";
import {
  getSupabaseMemberProfileUpdateEnvFromVite,
  isSupabaseDevProfileUpdatesEnabled,
  updateMemberProfileInSupabaseDev,
} from "@/lib/plp-supabase-member-profile-update";

export function CompleteProfilePage() {
  const router = useRouter();
  const { user, isLoaded } = useUser();
  const { signOut } = useClerk();
  const { getToken } = useAuth();
  const profileCreateEnv = getSupabaseMemberAuthEnvFromVite();
  const profileUpdateEnv = getSupabaseMemberProfileUpdateEnvFromVite();
  const useSupabaseProfileCreate = isSupabaseDevProfileCreateEnabled(profileCreateEnv);
  const useSupabaseProfileUpdates = isSupabaseDevProfileUpdatesEnabled(profileUpdateEnv);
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
  const existingProfile = useMemberProfileQuery(user?.id, isLoaded && Boolean(user)) as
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
      <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
        <section className="soft-card w-full max-w-md p-6 text-center">
          <h1 className="text-lg font-semibold text-[var(--ink)]">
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
            className="soft-button-primary mt-5"
          >
            Coba Lagi
          </button>
        </section>
      </main>
    );
  }

  if (!isLoaded || !user) {
    return slowLoading ? (
      <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
        <div className="soft-card w-full max-w-md p-6 text-center">
          <p className="text-sm text-[var(--ink-secondary)]">Profil belum kebaca.</p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-4 soft-button-primary"
          >
            Refresh halaman
          </button>
        </div>
      </main>
    ) : (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading...</p>
      </main>
    );
  }

  const mode = getCompleteProfileMode(existingProfile);

  // Profile-table query still loading. Do not show the form or submit
  // until we know create vs update.
  if (mode === "loading") {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Ngecek profil lu pak...</p>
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
      <main className="page-shell calm onboarding-v2-flow">
        <div className="onboarding-v2-layout mx-auto max-w-[1160px] py-10">
          <aside className="onboarding-v2-context">
            <p className="eyebrow">PLP / member setup</p>
            <h2>Rapikan data, lalu kembali ke room.</h2>
            <p>Alur ini tetap memakai data profil dan verifikasi yang sama.</p>
          </aside>
          <div className="onboarding-v2-form">
            <header className="mb-8 text-center">
              <p className="eyebrow">Pak Login Pak</p>
              <h1 className="hero-display-md mt-1">Profil Lu Udah Ada</h1>
              <p className="mt-2 text-sm text-[var(--ink-secondary)]">
                Cek lagi datanya, update kalau perlu, terus masuk dashboard pak.
              </p>
            </header>
            <div className="onboarding-v2-form-surface">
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
                  const onboardingProfile = {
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
                  };
                  const result = (await (useSupabaseProfileUpdates
                    ? updateMemberProfileInSupabaseDev(
                        profileUpdateEnv,
                        onboardingProfile,
                        "onboarding",
                        () => getToken(),
                      )
                    : submitOnboarding({ clerkUserId: user.id, ...onboardingProfile }))) as {
                    profileUpdateStatus?: "pending" | null;
                  };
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
    <main className="page-shell calm onboarding-v2-flow">
      <div className="onboarding-v2-layout mx-auto max-w-[1160px] py-10">
        <aside className="onboarding-v2-context">
          <p className="eyebrow">PLP / member setup</p>
          <h2>Satu profil untuk seluruh malam main.</h2>
          <p>Isi seperlunya. Admin tetap menjadi pemilik proses verifikasi.</p>
        </aside>
        <div className="onboarding-v2-form">
          <header className="mb-8 text-center">
            <p className="eyebrow">Pak Login Pak</p>
            <h1 className="hero-display-md mt-1">Lengkapi Profil</h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Sekali isi, dipake terus buat semua tournament. Lu udah login sebagai{" "}
              <span className="font-semibold text-[var(--ink)]">{accountLabel}</span>.
            </p>
            <button
              type="button"
              onClick={() => signOut({ redirectUrl: "/sign-in" })}
              className="account-switch-button mt-3 inline-flex w-full items-center justify-center gap-2 rounded-[14px] border border-[var(--line-strong)] bg-[var(--surface)] px-4 py-2.5 text-sm text-[var(--ink-secondary)] shadow-sm transition-colors hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:border-[var(--ink-secondary)] active:bg-[var(--surface-body)] focus-visible:ring-2 focus-visible:ring-[var(--action)] focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface-frame)] focus-visible:outline-none"
            >
              <RefreshCw className="h-4 w-4" aria-hidden="true" />
              <span>Bukan akun kamu?</span>
              <span className="font-semibold text-[var(--ink)]">Ganti akun</span>
            </button>
          </header>

          <div className="onboarding-v2-form-surface">
            <OnboardingFlow
              clerkUserId={user.id}
              email={user.primaryEmailAddress?.emailAddress ?? undefined}
              username={user.username ?? undefined}
              fullName={user.fullName ?? user.firstName ?? undefined}
              avatar={user.imageUrl || undefined}
              onCreateProfile={async (values) => {
                if (useSupabaseProfileCreate) {
                  await createMemberProfileInSupabaseDev(
                    profileCreateEnv,
                    { ...values, avatar: user.imageUrl || undefined },
                    () => getToken(),
                  );
                  return;
                }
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
