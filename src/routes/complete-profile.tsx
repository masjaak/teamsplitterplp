// /complete-profile: onboarding.
//
// Phase 2: before showing the blank profile form, we check whether the
// logged-in Clerk user matches an imported member record (Database
// Member). Flow states come from src/lib/member-match.ts:
//   - auto_link_available → offer one-tap connect (server re-verifies)
//   - claim_candidates    → user picks a row, admin approves later
//   - pending_claim       → waiting on admin; can still fill manually
//   - claim_rejected / manual_profile / already_linked → manual form
//
// Private fields (phone/raw row) are never returned by the status query;
// only safe preview fields + a masked email are shown.

import { createFileRoute, useRouter } from "@tanstack/react-router";
import { useCallback, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk, useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import {
  CheckCircle2,
  UserCheck,
  Clock,
  ShieldQuestion,
  RefreshCw,
  ExternalLink,
} from "lucide-react";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCompleteProfileMode } from "@/lib/complete-profile-mode";
import { DEFAULT_AUTHENTICATED_APP_ROUTE, resolveAuthenticatedAppRedirect } from "@/lib/auth-view";
import { MARITAL_STATUS_OPTIONS, type MaritalStatus } from "@/lib/onboarding-eligibility";

export const Route = createFileRoute("/complete-profile")({
  head: () => ({
    meta: [{ title: "Lengkapi Profil: Pak Login Pak" }],
  }),
  component: CompleteProfile,
});

type SafeRow = {
  _id: string;
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  emailMasked: string | null;
  status: string;
};

type LinkStatus =
  | { state: "manual_profile" }
  | { state: "already_linked"; linkedRow: SafeRow }
  | { state: "pending_claim"; claimedRow: SafeRow | null; matchReason: string }
  | { state: "claim_rejected" }
  | {
      state: "auto_link_available";
      autoLinkRow: SafeRow;
      matchReason: string;
      confidence: string;
    }
  | { state: "claim_candidates"; candidates: SafeRow[] };

function CompleteProfile() {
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

function OnboardingFlow({
  clerkUserId,
  email,
  username,
  fullName,
  onCreateProfile,
  redirectTo,
  navigateAfterOnboarding,
  onExit,
}: {
  clerkUserId: string;
  email?: string;
  username?: string;
  fullName?: string;
  avatar?: string;
  onCreateProfile: (values: ProfileFormValues) => Promise<void>;
  redirectTo: string;
  navigateAfterOnboarding: (destination: string) => Promise<void>;
  onExit: () => void;
}) {
  const status = useQuery(anyApi.memberLink.getMyMemberLinkStatus, {
    clerkUserId,
    email,
    username,
  }) as LinkStatus | undefined;

  const linkRow = useMutation(anyApi.memberLink.linkMyMemberRow);
  const requestClaim = useMutation(anyApi.memberLink.requestMemberClaim);

  // Local overrides so the user can always fall through to the manual
  // form regardless of the matched state.
  const [forceManual, setForceManual] = useState(false);
  const [prefill, setPrefill] = useState<Partial<ProfileFormValues>>({});
  const [claimSent, setClaimSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | undefined>();
  const [eligibilityAttested, setEligibilityAttested] = useState(false);
  const [eligibilityConfirmed, setEligibilityConfirmed] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const communitySettings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | { sosmedLinks?: Array<{ platform: string; username: string; url: string }> }
    | null
    | undefined;
  const slowLoading = useSlowLoading(status === undefined);

  const formInitial = useMemo<Partial<ProfileFormValues>>(
    () => ({ displayName: fullName ?? "", whatsappName: "", ...prefill }),
    [fullName, prefill],
  );

  async function handleConnect(rowId: string) {
    setBusy(true);
    try {
      const res = (await linkRow({
        clerkUserId,
        memberDatabaseRowId: rowId,
        email,
        username,
      })) as {
        linked: boolean;
        profileExists: boolean;
        prefill: Partial<ProfileFormValues>;
      };
      if (res.profileExists) {
        toast.success("Data member tersambung. Selamat datang kembali, pak!");
        await navigateAfterOnboarding(redirectTo);
        return;
      }
      // New user: prefill the form from the matched row, let them confirm.
      setPrefill({ ...res.prefill });
      setForceManual(true);
      toast.success("Data member ketemu! Cek datanya, lalu simpan profil.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal menyambungkan data member."));
    } finally {
      setBusy(false);
    }
  }

  async function handleClaim(rowId: string, reason: string) {
    setBusy(true);
    try {
      await requestClaim({
        clerkUserId,
        memberDatabaseRowId: rowId,
        matchReason: normalizeClaimReason(reason),
        requesterName: fullName,
        requesterEmail: email,
      });
      setClaimSent(true);
      toast.success("Klaim dikirim. Tunggu admin approve dulu pak.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal mengirim klaim."));
    } finally {
      setBusy(false);
    }
  }

  if (submitted) {
    return (
      <OnboardingSuccess
        socialLinks={communitySettings?.sosmedLinks ?? []}
        redirectTo={redirectTo}
        navigateAfterOnboarding={navigateAfterOnboarding}
      />
    );
  }

  if (!eligibilityConfirmed) {
    return (
      <EligibilityStep
        maritalStatus={maritalStatus}
        eligibilityAttested={eligibilityAttested}
        onStatusChange={(value) => {
          setMaritalStatus(value);
          setEligibilityAttested(false);
        }}
        onAttestationChange={setEligibilityAttested}
        onContinue={() => setEligibilityConfirmed(true)}
        onExit={onExit}
      />
    );
  }

  // Loading.
  if (status === undefined) {
    return slowLoading ? (
      <div className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
        Ngecek data member lama…
      </div>
    ) : (
      <p className="text-center text-sm text-[var(--ink-muted)]">Loading…</p>
    );
  }

  const manualForm = (
    <ProfileForm
      initial={{
        ...formInitial,
        maritalStatus,
        eligibilityAttested,
      }}
      staged
      onBack={() => setEligibilityConfirmed(false)}
      onSubmit={async (values) => {
        try {
          await onCreateProfile(values);
          setSubmitted(true);
          toast.success(
            "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
          );
        } catch (err) {
          toast.error(extractErrorMessage(err, "Gagal save profil."));
          throw err;
        }
      }}
      submitLabel="Selesai, masuk dashboard"
    />
  );

  if (forceManual) return manualForm;

  // State 5: already linked (rare on onboarding; user has no profile yet).
  if (status.state === "already_linked") {
    return (
      <>
        <InfoCard
          icon={<CheckCircle2 className="h-5 w-5 text-emerald-600" />}
          title="Data member sudah tersambung."
          body="Lengkapi profil mabar lu di bawah ya, pak."
        />
        <div className="mt-5">{manualForm}</div>
      </>
    );
  }

  // State 1: auto-link available.
  if (status.state === "auto_link_available") {
    const r = status.autoLinkRow;
    return (
      <section className="soft-card p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <UserCheck className="h-5 w-5 text-emerald-600" />
          <h2 className="text-base font-bold text-[var(--ink)]">Pak, data member lu ketemu.</h2>
        </div>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Kami nemu data lama yang cocok dengan akun ini.
        </p>
        <RowPreview row={r} />
        <div className="mt-4 flex flex-wrap gap-2">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleConnect(r._id)}
            className="soft-button-primary disabled:opacity-50"
          >
            {busy ? "Menyambungkan…" : "Sambungkan Data Member"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setForceManual(true)}
            className="soft-button-secondary"
          >
            Bukan punya gue
          </button>
        </div>
      </section>
    );
  }

  // State 2: claim candidates.
  if (status.state === "claim_candidates" && !claimSent) {
    return (
      <section className="space-y-4">
        <InfoCard
          icon={<ShieldQuestion className="h-5 w-5 text-sky-600" />}
          title="Kayaknya data member lu sudah ada."
          body="Pilih data yang sesuai, nanti admin cek dulu."
        />
        {status.candidates.map((c) => (
          <div key={c._id} className="soft-card p-4">
            <RowPreview row={c} />
            <button
              type="button"
              disabled={busy}
              onClick={() => handleClaim(c._id, "nickname")}
              className="soft-button-primary mt-3 disabled:opacity-50"
            >
              Ajukan Klaim
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setForceManual(true)}
          className="soft-button-secondary w-full"
        >
          Lengkapi Profil Manual
        </button>
      </section>
    );
  }

  // State 3: pending claim (or just-sent claim).
  if (status.state === "pending_claim" || claimSent) {
    return (
      <>
        <InfoCard
          icon={<Clock className="h-5 w-5 text-amber-600" />}
          title="Klaim data member sedang dicek admin."
          body="Sambil nunggu, lu tetap bisa lengkapi profil manual."
        />
        <div className="mt-5">{manualForm}</div>
      </>
    );
  }

  // State 4: claim rejected.
  if (status.state === "claim_rejected") {
    return (
      <>
        <InfoCard
          icon={<ShieldQuestion className="h-5 w-5 text-[var(--ink-muted)]" />}
          title="Klaim sebelumnya belum disetujui."
          body="Gak apa-apa, lengkapi profil mabar lu manual dulu pak."
        />
        <div className="mt-5">{manualForm}</div>
      </>
    );
  }

  // Default: no match, manual profile.
  return (
    <>
      <InfoCard title="Belum ketemu data lama." body="Lengkapi profil mabar dulu pak." />
      <div className="mt-5">{manualForm}</div>
    </>
  );
}

function EligibilityStep({
  maritalStatus,
  eligibilityAttested,
  onStatusChange,
  onAttestationChange,
  onContinue,
  onExit,
}: {
  maritalStatus?: MaritalStatus;
  eligibilityAttested: boolean;
  onStatusChange: (value: MaritalStatus | undefined) => void;
  onAttestationChange: (value: boolean) => void;
  onContinue: () => void;
  onExit: () => void;
}) {
  const [error, setError] = useState<string | null>(null);
  const ineligible = maritalStatus === "never_married";

  return (
    <section className="soft-card space-y-5 p-6 sm:p-7" aria-labelledby="eligibility-heading">
      <div>
        <p className="eyebrow">Step 1: Cek Kelayakan</p>
        <h2 id="eligibility-heading" className="mt-1 text-lg font-bold text-[var(--ink)]">
          Sebelum lanjut, cek dulu ya pak
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Pak Login Pak memang dibuat khusus untuk bapak-bapak yang sudah menikah atau berstatus
          duda. Cukup berdasarkan pernyataan Bapak sendiri. Tidak perlu kirim dokumen.
        </p>
      </div>

      <fieldset>
        <legend className="mb-2 text-sm font-semibold text-[var(--ink)]">Status pernikahan</legend>
        <div className="space-y-2">
          {MARITAL_STATUS_OPTIONS.map((option) => (
            <label
              key={option.value}
              className={`flex cursor-pointer items-start gap-3 rounded-2xl border p-4 transition-colors ${
                maritalStatus === option.value
                  ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                  : "border-[var(--line)] hover:border-[var(--line-strong)]"
              }`}
            >
              <input
                type="radio"
                name="maritalStatus"
                value={option.value}
                checked={maritalStatus === option.value}
                onChange={() => {
                  onStatusChange(option.value);
                  setError(null);
                }}
                className="mt-1 h-4 w-4 shrink-0"
              />
              <span>
                <span className="block text-sm font-semibold text-[var(--ink)]">
                  {option.label}
                </span>
                <span className="mt-0.5 block text-xs leading-relaxed text-[var(--ink-secondary)]">
                  {option.description}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      {ineligible ? (
        <div
          className="rounded-2xl border border-amber-200 bg-amber-50 p-4 text-sm text-amber-950"
          role="alert"
        >
          <p className="font-semibold">Belum bisa lanjut ke pendaftaran membership.</p>
          <p className="mt-1 leading-relaxed">
            Pak Login Pak saat ini dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus
            duda.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => onStatusChange(undefined)}
              className="soft-button-secondary"
            >
              Ubah jawaban
            </button>
            <button type="button" onClick={onExit} className="soft-button-secondary">
              Keluar
            </button>
          </div>
        </div>
      ) : null}

      {maritalStatus && !ineligible ? (
        <label className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
          <input
            type="checkbox"
            checked={eligibilityAttested}
            onChange={(event) => {
              onAttestationChange(event.target.checked);
              setError(null);
            }}
            className="mt-0.5 h-4 w-4 shrink-0"
          />
          <span className="text-sm leading-relaxed text-[var(--ink-secondary)]">
            Saya menyatakan informasi yang saya isi benar dan memahami bahwa Pak Login Pak merupakan
            komunitas yang dikhususkan untuk bapak-bapak yang sudah menikah atau berstatus duda.
          </span>
        </label>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}

      <div className="onboarding-actions grid grid-cols-2 gap-2">
        <button type="button" onClick={onExit} className="soft-button-secondary">
          Keluar
        </button>
        <button
          type="button"
          disabled={!maritalStatus || ineligible || !eligibilityAttested}
          onClick={() => {
            if (!eligibilityAttested) {
              setError("Pernyataan kelayakan wajib dicentang.");
              return;
            }
            onContinue();
          }}
          className="soft-button-primary disabled:cursor-not-allowed disabled:opacity-50"
        >
          Lanjut
        </button>
      </div>
    </section>
  );
}

const SOCIAL_CTA_META: Record<string, { action: string }> = {
  youtube: { action: "Subscribe YouTube" },
  instagram: { action: "Follow Instagram" },
  threads: { action: "Follow Threads" },
  tiktok: { action: "Follow TikTok" },
};

function OnboardingSuccess({
  socialLinks,
  redirectTo,
  navigateAfterOnboarding,
}: {
  socialLinks: Array<{ platform: string; username: string; url: string }>;
  redirectTo: string;
  navigateAfterOnboarding: (destination: string) => Promise<void>;
}) {
  const channels = socialLinks.filter((link) => SOCIAL_CTA_META[link.platform] && link.url);
  return (
    <section className="soft-card space-y-5 p-6 text-center sm:p-7" role="status">
      <CheckCircle2 className="mx-auto h-10 w-10 text-emerald-600" aria-hidden="true" />
      <div>
        <h2 className="text-lg font-bold text-[var(--ink)]">Pendaftaran berhasil dikirim.</h2>
        <p className="mt-2 text-sm leading-relaxed text-[var(--ink-secondary)]">
          Admin akan review data Bapak dulu. Pantau Inbox PLP untuk kabar berikutnya.
        </p>
      </div>

      {channels.length > 0 ? (
        <div className="border-t border-[var(--line)] pt-5 text-left">
          <p className="text-sm font-semibold text-[var(--ink)]">Sambil menunggu review Admin</p>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Ikuti kanal resmi Pak Login Pak biar gak ketinggalan mabar, turnamen, dan pengumuman.
          </p>
          <div className="mt-3 grid gap-2 sm:grid-cols-2">
            {channels.map((link) => {
              const meta = SOCIAL_CTA_META[link.platform];
              return (
                <a
                  key={`${link.platform}-${link.url}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex items-center justify-between rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-4 py-3 text-sm font-semibold text-[var(--ink)] transition-colors hover:bg-[var(--surface)]"
                >
                  <span>{meta.action}</span>
                  <ExternalLink className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
                </a>
              );
            })}
          </div>
          <p className="mt-3 text-xs text-[var(--ink-muted)]">
            Opsional. Tidak memengaruhi hasil review membership.
          </p>
        </div>
      ) : null}

      <button
        type="button"
        onClick={() => void navigateAfterOnboarding(redirectTo)}
        className="soft-button-primary w-full"
      >
        Masuk ke dashboard
      </button>
    </section>
  );
}

function RowPreview({ row }: { row: SafeRow }) {
  return (
    <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-sm">
      <Field label="Nickname MLBB" value={row.mlbbNickname ?? row.plpUsername} />
      <Field label="Role" value={row.role} />
      <Field label="Rank" value={row.rank} />
      <Field label="ID MLBB" value={row.mlbbId} />
      {row.emailMasked && <Field label="Email" value={row.emailMasked} />}
    </div>
  );
}

function Field({ label, value }: { label: string; value: string | null | undefined }) {
  if (!value) return null;
  return (
    <div className="flex items-center justify-between gap-3 py-0.5">
      <span className="text-xs text-[var(--ink-muted)]">{label}</span>
      <span className="text-[var(--ink)]">{value}</span>
    </div>
  );
}

function InfoCard({ icon, title, body }: { icon?: React.ReactNode; title: string; body: string }) {
  return (
    <div className="soft-card p-5">
      <div className="flex items-center gap-2">
        {icon}
        <h2 className="text-base font-bold text-[var(--ink)]">{title}</h2>
      </div>
      <p className="mt-1 text-sm text-[var(--ink-secondary)]">{body}</p>
    </div>
  );
}

function normalizeClaimReason(
  reason: string,
): "email" | "mlbbId" | "username" | "nickname" | "manual" {
  if (reason === "email" || reason === "mlbbId" || reason === "username" || reason === "nickname")
    return reason;
  return "manual";
}

function getSafeRedirectTo() {
  if (typeof window === "undefined") return DEFAULT_AUTHENTICATED_APP_ROUTE;
  return resolveAuthenticatedAppRedirect(
    new URLSearchParams(window.location.search).get("redirectTo"),
  );
}
