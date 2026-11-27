// Member matching and claims stay separate from route auth and profile loading.
import { useMemo, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { toast } from "sonner";
import { CheckCircle, Clock, Question, UserCheck } from "@phosphor-icons/react/ssr";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { type MaritalStatus } from "@/lib/onboarding-eligibility";
import { EligibilityStep } from "./EligibilityStep";
import { OnboardingSuccess } from "./OnboardingSuccess";
import { InfoCard, RowPreview } from "./OnboardingMemberCards";
import { normalizeClaimReason } from "./helpers";
import type { LinkStatus } from "./types";

export function OnboardingFlow({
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
    { sosmedLinks?: Array<{ platform: string; username: string; url: string }> } | null | undefined;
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
      <p className="plp-m-feedback plp-m-feedback--warning" role="status">
        Ngecek data member lama…
      </p>
    ) : (
      <p className="plp-m-body-secondary" aria-busy="true">
        Loading…
      </p>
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
        await onCreateProfile(values);
        setSubmitted(true);
        toast.success(
          "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
        );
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
          icon={<CheckCircle size={20} aria-hidden />}
          tone="success"
          title="Data member sudah tersambung."
          body="Lengkapi profil mabar lu di bawah ya, pak."
        />
        {manualForm}
      </>
    );
  }

  // State 1: auto-link available.
  if (status.state === "auto_link_available") {
    const r = status.autoLinkRow;
    return (
      <section className="plp-m-section">
        <InfoCard
          icon={<UserCheck size={20} aria-hidden />}
          tone="success"
          title="Pak, data member lu ketemu."
          body="Kami nemu data lama yang cocok dengan akun ini."
        />
        <RowPreview row={r} />
        <div className="plp-m-form-actions">
          <button
            type="button"
            disabled={busy}
            onClick={() => handleConnect(r._id)}
            className="plp-m-btn"
          >
            {busy ? "Menyambungkan…" : "Sambungkan Data Member"}
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => setForceManual(true)}
            className="plp-m-btn plp-m-btn--secondary"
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
      <section className="plp-m-section">
        <InfoCard
          icon={<Question size={20} aria-hidden />}
          title="Kayaknya data member lu sudah ada."
          body="Pilih data yang sesuai, nanti admin cek dulu."
        />
        {status.candidates.map((c) => (
          <div key={c._id} className="plp-m-onboarding-candidate">
            <RowPreview row={c} />
            <button
              type="button"
              disabled={busy}
              onClick={() => handleClaim(c._id, "nickname")}
              className="plp-m-btn plp-m-btn--fixed"
            >
              Ajukan Klaim
            </button>
          </div>
        ))}
        <button
          type="button"
          onClick={() => setForceManual(true)}
          className="plp-m-btn plp-m-btn--secondary"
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
          icon={<Clock size={20} aria-hidden />}
          tone="warning"
          title="Klaim data member sedang dicek admin."
          body="Sambil nunggu, lu tetap bisa lengkapi profil manual."
        />
        {manualForm}
      </>
    );
  }

  // State 4: claim rejected.
  if (status.state === "claim_rejected") {
    return (
      <>
        <InfoCard
          icon={<Question size={20} aria-hidden />}
          title="Klaim sebelumnya belum disetujui."
          body="Gak apa-apa, lengkapi profil mabar lu manual dulu pak."
        />
        {manualForm}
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
