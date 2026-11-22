import { SignIn, SignUp, useAuth, useClerk, useUser } from "@clerk/tanstack-react-start";
import { useEffect, useState } from "react";
import { ProfileForm, type ProfileFormValues } from "@/components/ProfileForm";
import { EligibilityStep } from "@/features/onboarding/EligibilityStep";
import type { MaritalStatus } from "@/lib/onboarding-eligibility";
import {
  memberCoreConfig,
  profilePayload,
  readMemberProfile,
  readPendingMemberUpdate,
  saveMemberProfile,
  type MemberRecord,
  type MemberRuntimeEnv,
} from "@/lib/plp-supabase-member-core";

/** No Convex provider, Convex hook or profile-data fallback. */
const env = import.meta.env as MemberRuntimeEnv;

function t(row: MemberRecord | null, key: string, fallback = ""): string {
  const value = row?.[key];
  return typeof value === "string" ? value : fallback;
}
function b(row: MemberRecord | null, key: string, fallback = false): boolean {
  return typeof row?.[key] === "boolean" ? row[key] as boolean : fallback;
}
function n(row: MemberRecord | null, key: string): number | undefined {
  return typeof row?.[key] === "number" ? row[key] as number : undefined;
}
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "Layanan member belum tersedia.";
}
function initialValues(row: MemberRecord | null): Partial<ProfileFormValues> {
  return {
    displayName: t(row,"display_name"),
    plpUsername: t(row,"plp_username"),
    discordUsername: t(row,"discord_username"),
    whatsappName: t(row,"whatsapp_name"),
    ingameNickname: t(row,"ingame_nickname_display") || t(row,"ingame_nickname"),
    mobileLegendId: t(row,"mobile_legend_id"),
    mlbbId: t(row,"mlbb_id") || t(row,"mobile_legend_id"),
    mlbbServer: t(row,"mlbb_server"),
    mlbbServerId: t(row,"mlbb_server_id"),
    mainRole: t(row,"main_role"),
    secondaryRole: t(row,"secondary_role"),
    currentRank: t(row,"current_rank"),
    currentRankStars: n(row,"current_rank_stars"),
    usualPlayTime: t(row,"usual_play_time"),
    province: t(row,"province"),
    cityOrRegency: t(row,"city_or_regency"),
    district: t(row,"district"),
    alreadyJoinedCommunityGroup: t(row,"already_joined_community_group")==="yes" ? "yes" : "no",
    referralName: t(row,"referral_name"),
    reasonToJoin: t(row,"reason_to_join"),
    cultureConsent: b(row,"culture_consent"),
    notificationConsent: n(row,"notification_consent_at_ms") !== undefined,
    registrationMode: t(row,"registration_mode")==="team" ? "team" : "solo",
    allowNotifications: b(row,"allow_notifications",true),
  };
}

export function MemberRecoveryPage() {
  const { isLoaded, isSignedIn, userId, getToken } = useAuth();
  const { user } = useUser();
  const { signOut } = useClerk();
  const [profile, setProfile] = useState<MemberRecord | null | undefined>(undefined);
  const [pending, setPending] = useState<Record<string, unknown> | null>(null);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [loading, setLoading] = useState(false);
  const [authMode, setAuthMode] = useState<"sign-in" | "sign-up">("sign-in");
  const [maritalStatus, setMaritalStatus] = useState<MaritalStatus | undefined>();
  const [eligibilityAttested, setEligibilityAttested] = useState(false);
  const [eligibilityConfirmed, setEligibilityConfirmed] = useState(false);
  let configured = true;
  try { memberCoreConfig(env); } catch { configured = false; }

  useEffect(() => {
    if (!configured || !isLoaded || !isSignedIn || !userId) return;
    let active = true;
    setProfile(undefined);
    setError("");
    void readMemberProfile(env,getToken,userId).then(async result => {
      if (!active) return;
      setProfile(result);
      const update = await readPendingMemberUpdate(env,getToken).catch(() => null);
      if (active) setPending(update);
    }).catch(err => {
      if (active) setError(errorText(err));
    });
    return () => { active = false; };
  }, [configured,isLoaded,isSignedIn,userId,getToken]);

  const reload = async () => {
    if (!userId) return;
    setLoading(true);
    setError("");
    try {
      const next = await readMemberProfile(env,getToken,userId);
      setProfile(next);
      setPending(await readPendingMemberUpdate(env,getToken).catch(() => null));
    } catch (err) { setError(errorText(err)); }
    finally { setLoading(false); }
  };

  if (!configured) return (
    <main className="page-shell mx-auto max-w-xl p-6">
      <section className="soft-card p-6">
        <h1 className="text-lg font-semibold">Database PLP belum terhubung</h1>
        <p className="mt-2 text-sm">Konfigurasi Supabase environment tidak sesuai. Tidak ada fallback ke Convex.</p>
      </section>
    </main>
  );

  if (!isLoaded) return <main className="page-shell p-6">Memuat sesi Clerk…</main>;

  if (!isSignedIn || !userId) return (
    <main className="page-shell mx-auto max-w-xl px-4 py-10">
      <header className="mb-6 text-center">
        <p className="eyebrow">Pak Login Pak</p>
        <h1 className="hero-display-md">Login Member</h1>
        <p className="mt-2 text-sm">Login atau buat akun Clerk untuk mengisi dan memperbarui data member.</p>
      </header>
      <div className="flex justify-center">
        {authMode === "sign-in" ? (
          <SignIn routing="hash" forceRedirectUrl="/profile" />
        ) : (
          <SignUp routing="hash" forceRedirectUrl="/profile" />
        )}
      </div>
      <div className="mt-5 flex justify-center">
        <button className="soft-button-secondary" type="button"
          onClick={() => setAuthMode(x => x === "sign-in" ? "sign-up" : "sign-in")}>
          {authMode === "sign-in" ? "Belum punya akun? Daftar" : "Sudah punya akun? Login"}
        </button>
      </div>
    </main>
  );

  const status = profile?.member_status ?? "belum_terdaftar";
  const onboarding = !profile || status === "needs_review" || status === "pending_review"
    || status === "needs_update";
  const blocked = status === "banned" || status === "rejected" ||
    profile?.moderation_status === "blocked" || profile?.moderation_status === "security_review";

  async function submit(values: ProfileFormValues) {
    if (!userId) throw new Error("Sesi Clerk belum tersedia.");
    setError("");
    setNotice("");
    const mode = !profile ? "create" : onboarding ? "onboarding" : "edit";
    // Performs client-side consent checks; server repeats all checks under RLS.
    profilePayload(values,mode,user?.imageUrl);
    const result = await saveMemberProfile(env,getToken,mode,values,user?.imageUrl);
    if (!result.ok) throw new Error("Data belum tersimpan.");
    const after = await readMemberProfile(env,getToken,userId);
    if (!after) throw new Error("Data dikirim tapi readback belum tersedia. Hubungi admin.");
    setProfile(after);
    const update = await readPendingMemberUpdate(env,getToken).catch(() => null);
    setPending(update);
    setNotice(result.profileUpdateStatus === "pending"
      ? "Perubahan profil dikirim dan menunggu review admin PLP."
      : "Data profil berhasil disimpan di Supabase.");
    if (mode === "create") setEligibilityConfirmed(false);
  }

  return (
    <main className="page-shell calm mx-auto max-w-4xl px-4 py-8">
      <header className="mb-7">
        <p className="eyebrow">Pak Login Pak / Member</p>
        <h1 className="hero-display-md">Data Member</h1>
        <p className="mt-2 text-sm">Login dan data profil langsung melalui Clerk + Supabase, tanpa Convex.</p>
        <div className="mt-4 flex flex-wrap items-center gap-3">
          <span className="rounded-full border border-[var(--line)] px-3 py-1 text-sm">
            Status: {status}
          </span>
          <button type="button" className="soft-button-secondary" disabled={loading}
            onClick={() => void reload()}>Refresh data</button>
          <button type="button" className="soft-button-secondary"
            onClick={() => void signOut({ redirectUrl: "/sign-in" })}>Logout</button>
        </div>
      </header>
      {error && <section role="alert" className="soft-card mb-5 p-4 text-sm text-destructive">
        {error}
      </section>}
      {notice && <section role="status" className="soft-card mb-5 p-4 text-sm">
        {notice}
      </section>}
      {pending?.status === "pending" && (
        <section className="soft-card mb-5 p-4 text-sm">
          Update terakhir masih menunggu review admin.
        </section>
      )}
      {profile === undefined ? (
        <section className="soft-card p-6">Memeriksa data profil…</section>
      ) : blocked ? (
        <section className="soft-card p-6">
          <h2 className="font-semibold">Akun membutuhkan keputusan admin</h2>
          <p className="mt-2 text-sm">Status saat ini: {status}. Hubungi admin PLP untuk pemeriksaan.</p>
        </section>
      ) : onboarding && !eligibilityConfirmed ? (
        <EligibilityStep
          maritalStatus={maritalStatus}
          eligibilityAttested={eligibilityAttested}
          onStatusChange={setMaritalStatus}
          onAttestationChange={setEligibilityAttested}
          onContinue={() => setEligibilityConfirmed(true)}
          onExit={() => void signOut({ redirectUrl: "/sign-in" })}
        />
      ) : (
        <section className="soft-card p-5">
          <h2 className="mb-4 text-lg font-semibold">
            {!profile ? "Lengkapi data member" : onboarding ? "Perbarui data untuk review" : "Edit profil"}
          </h2>
          <ProfileForm
            key={(profile?.convex_id ?? "new") + (onboarding ? ":onboarding" : ":edit")}
            initial={{
              ...initialValues(profile),
              ...(onboarding ? { maritalStatus, eligibilityAttested } : {}),
            }}
            staged={onboarding}
            onBack={() => setEligibilityConfirmed(false)}
            onSubmit={submit}
            submitLabel={onboarding ? "Kirim data untuk review admin" : "Simpan perubahan"}
            submittingLabel="Menyimpan ke Supabase…"
            submitErrorFallback="Data belum tersimpan. Periksa koneksi dan coba lagi."
          />
        </section>
      )}
    </main>
  );
}
