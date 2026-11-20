// Member matching and claims stay separate from route auth and profile loading.
import { useEffect, useMemo, useState } from "react";
import { useAuth } from "@clerk/tanstack-react-start";
import { useMutation as useConvexMutation, useQuery as useConvexQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  useMutation as useTanstackMutation,
  useQuery as useTanstackQuery,
  useQueryClient,
} from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2, UserCheck, Clock, ShieldQuestion } from "lucide-react";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { type MaritalStatus } from "@/lib/onboarding-eligibility";
import { EligibilityStep } from "./EligibilityStep";
import { OnboardingSuccess } from "./OnboardingSuccess";
import { InfoCard, RowPreview } from "./OnboardingMemberCards";
import { normalizeClaimReason } from "./helpers";
import type { LinkStatus } from "./types";
import {
  getMemberLinkStatusFromSupabaseDev,
  getSupabaseMemberAuthEnvFromVite,
  isSupabaseDevMemberLinkEnabled,
  linkMemberRowInSupabaseDev,
  requestMemberClaimInSupabaseDev,
  subscribeToSupabaseDevMemberLink,
} from "@/lib/plp-supabase-member-self";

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
  const { getToken } = useAuth();
  const queryClient = useQueryClient();
  const memberLinkEnv = useMemo(() => getSupabaseMemberAuthEnvFromVite(), []);
  const useSupabaseMemberLink = isSupabaseDevMemberLinkEnabled(memberLinkEnv);
  const memberLinkQueryKey = useMemo(
    () => ["plp", "staging", "supabase-dev", "memberLinkStatus", clerkUserId],
    [clerkUserId],
  );
  const supabaseStatus = useTanstackQuery({
    queryKey: memberLinkQueryKey,
    queryFn: () => getMemberLinkStatusFromSupabaseDev(memberLinkEnv, () => getToken()),
    enabled: useSupabaseMemberLink && Boolean(clerkUserId),
    retry: false,
  });
  const convexStatus = useConvexQuery(
    anyApi.memberLink.getMyMemberLinkStatus,
    useSupabaseMemberLink
      ? "skip"
      : {
          clerkUserId,
          email,
          username,
        },
  ) as LinkStatus | undefined;

  const status = useSupabaseMemberLink
    ? (supabaseStatus.data as LinkStatus | undefined)
    : convexStatus;
  useEffect(() => {
    if (!useSupabaseMemberLink) return;
    return subscribeToSupabaseDevMemberLink(
      memberLinkEnv,
      clerkUserId,
      () => getToken(),
      () => {
        void queryClient.invalidateQueries({ queryKey: memberLinkQueryKey });
      },
    );
  }, [
    useSupabaseMemberLink,
    memberLinkEnv,
    clerkUserId,
    getToken,
    memberLinkQueryKey,
    queryClient,
  ]);
  if (useSupabaseMemberLink && supabaseStatus.error) throw supabaseStatus.error;

  const linkRow = useConvexMutation(anyApi.memberLink.linkMyMemberRow);
  const requestClaim = useConvexMutation(anyApi.memberLink.requestMemberClaim);
  const supabaseLinkRow = useTanstackMutation({
    mutationFn: (rowId: string) =>
      linkMemberRowInSupabaseDev(memberLinkEnv, rowId, () => getToken()),
  });
  const supabaseRequestClaim = useTanstackMutation({
    mutationFn: (input: { rowId: string; reason: string; requesterName?: string }) =>
      requestMemberClaimInSupabaseDev(
        memberLinkEnv,
        {
          memberDatabaseRowId: input.rowId,
          matchReason: input.reason,
          requesterName: input.requesterName,
        },
        () => getToken(),
      ),
  });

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
  const communitySettings = useConvexQuery(anyApi.community.getCommunitySettings, {}) as
    { sosmedLinks?: Array<{ platform: string; username: string; url: string }> } | null | undefined;
  const slowLoading = useSlowLoading(status === undefined);

  const formInitial = useMemo<Partial<ProfileFormValues>>(
    () => ({ displayName: fullName ?? "", whatsappName: "", ...prefill }),
    [fullName, prefill],
  );

  async function handleConnect(rowId: string) {
    setBusy(true);
    try {
      const res = (
        useSupabaseMemberLink
          ? await supabaseLinkRow.mutateAsync(rowId)
          : await linkRow({ clerkUserId, memberDatabaseRowId: rowId, email, username })
      ) as {
        linked: boolean;
        profileExists: boolean;
        prefill: Partial<ProfileFormValues>;
      };
      if (useSupabaseMemberLink)
        void queryClient.invalidateQueries({ queryKey: memberLinkQueryKey });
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
      if (useSupabaseMemberLink) {
        await supabaseRequestClaim.mutateAsync({
          rowId,
          reason: normalizeClaimReason(reason),
          requesterName: fullName,
        });
        void queryClient.invalidateQueries({ queryKey: memberLinkQueryKey });
      } else {
        await requestClaim({
          clerkUserId,
          memberDatabaseRowId: rowId,
          matchReason: normalizeClaimReason(reason),
          requesterName: fullName,
          requesterEmail: email,
        });
      }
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
