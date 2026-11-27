import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useClerk } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { UnsavedChangesDialog } from "./UnsavedChangesDialog";

// Edit mode — Pen lSqpv/lJ4Qn "Player Passport / Edit default", with the
// validation (a8UkbX), save-failure (jixni) and unsaved (b7u1L) states.
export function ProfileEditView({
  profile,
  user,
  nickDisplay,
  memberStatus,
  accountLabel,
  editDirty,
  setEditDirty,
  leaveRequested,
  setLeaveRequested,
  closeEdit,
  requestCloseEdit,
  setProfileUpdateNotice,
}: {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- same untyped profile row ProfilePage reads
  profile: any;
  user: { id: string; imageUrl?: string | null };
  nickDisplay: string;
  memberStatus: string;
  accountLabel: string;
  editDirty: boolean;
  setEditDirty: (dirty: boolean) => void;
  leaveRequested: boolean;
  setLeaveRequested: (value: boolean) => void;
  closeEdit: () => void;
  requestCloseEdit: () => void;
  setProfileUpdateNotice: (value: boolean) => void;
}) {
  const clerk = useClerk();
  const updateProfile = useMutation(anyApi.profiles.updateProfile);
  const submitOnboarding = useMutation(anyApi.profiles.submitOnboarding);
  return (
    <main className="plp-m-page plp-m-passport plp-m-edit">
      <button
        type="button"
        onClick={requestCloseEdit}
        className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
      >
        Kembali ke Passport
      </button>
      <section className="plp-m-intro">
        <h1 className="plp-m-page-title">Edit Profil</h1>
        <p className="plp-m-body-secondary">
          Perbarui identitas, profil main, dan preferensi komunitas.
        </p>
      </section>
      <p className="plp-m-slide-meta">
        {editDirty ? "Perubahan belum disimpan. " : ""}Tanda * berarti wajib diisi.
      </p>
      <UnsavedChangesDialog
        dirty={editDirty}
        leaveRequested={leaveRequested}
        onStay={() => setLeaveRequested(false)}
        onLeave={closeEdit}
      />
      <ProfileForm
        initial={{
          displayName: profile.displayName ?? "",
          plpUsername: profile.plpUsername ?? "",
          discordUsername: profile.discordUsername ?? "",
          whatsappName: profile.whatsappName ?? "",
          ingameNickname: nickDisplay ?? "",
          mobileLegendId: profile.mobileLegendId ?? "",
          mlbbServer: profile.mlbbServer ?? "",
          mlbbId: profile.mlbbId ?? "",
          mlbbServerId: profile.mlbbServerId ?? "",
          mainRole: profile.mainRole ?? "",
          secondaryRole: profile.secondaryRole ?? "",
          currentRank: profile.currentRank ?? "",
          currentRankStars: profile.currentRankStars ?? undefined,
          usualPlayTime: profile.usualPlayTime ?? "",
          province: profile.province ?? "",
          cityOrRegency: profile.cityOrRegency ?? "",
          district: profile.district ?? "",
          alreadyJoinedCommunityGroup: profile.alreadyJoinedCommunityGroup ?? "no",
          referralName: profile.referralName ?? "",
          reasonToJoin: profile.reasonToJoin ?? "",
          cultureConsent: profile.cultureConsent ?? false,
          registrationMode: (profile.registrationMode as "solo" | "team") ?? "solo",
          allowNotifications: profile.allowNotifications ?? true,
        }}
        onSubmit={async (values) => {
          const result =
            memberStatus === "verified_member"
              ? ((await updateProfile({
                  clerkUserId: user.id,
                  patch: {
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
                    registrationMode: values.registrationMode,
                    allowNotifications: values.allowNotifications,
                  },
                })) as { profileUpdateStatus?: "pending" | null })
              : ((await submitOnboarding({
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
                })) as { memberStatus?: "pending_review" | null });
          if (
            memberStatus === "verified_member" &&
            "profileUpdateStatus" in result &&
            result.profileUpdateStatus === "pending"
          ) {
            setProfileUpdateNotice(true);
            toast.success("Perubahan profile lu sudah dikirim dan menunggu review admin.");
          } else if (memberStatus === "verified_member") {
            toast.success("Tidak ada perubahan profile baru.");
          } else {
            toast.success(
              "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
            );
          }
          closeEdit();
        }}
        onCancel={requestCloseEdit}
        onDirtyChange={setEditDirty}
        accountSection={
          <fieldset className="plp-m-fieldset">
            <legend className="plp-m-section-title">Akun</legend>
            <p className="plp-m-fieldset-desc">Email dan foto dikelola melalui pengaturan akun.</p>
            <div className="plp-m-field-grid">
              <div className="plp-m-field-group">
                <label htmlFor="pf-accountEmail" className="plp-m-field-label">
                  Email akun
                </label>
                <input id="pf-accountEmail" className="soft-input" value={accountLabel} readOnly />
              </div>
              <button
                type="button"
                onClick={() => clerk.openUserProfile()}
                className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed plp-m-field-group--wide"
              >
                Buka foto &amp; akun
              </button>
            </div>
          </fieldset>
        }
        submitLabel="Simpan perubahan"
        submittingLabel="Menyimpan..."
        submitErrorFallback="Gagal update profil. Coba lagi."
      />
    </main>
  );
}
