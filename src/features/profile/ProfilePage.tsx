import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, useClerk } from "@clerk/tanstack-react-start";
import { CheckCircle, Clock, Prohibit, WarningCircle } from "@phosphor-icons/react/ssr";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { ProfileActiveTournaments } from "@/features/tournament-participation/ProfileActiveTournaments";
import { MemberLinkCard, ProfileBadgesSection } from "./ProfileAccountSections";
import { ProfileReviewCard } from "./ProfileReviewCard";
import {
  MemberStatusNotice,
  PendingProfileUpdateStatusNotice,
  ProfileAdminHelpCard,
  ProfileAdminHelpCardFallback,
  Row,
} from "./ProfileStatusSections";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { extractErrorMessage } from "@/lib/errors";
import { buildProfileMemberDisplay } from "@/lib/profile-member-display";
import { getInitialsSafe } from "@/lib/securityText";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCanonicalMemberStatus, getMissingMemberVerificationFields } from "@/lib/member-status";
import { formatMlbbIdentity, resolveMlbbIdentity } from "@/lib/mlbb-identity";

type ProfileRow = {
  _id: string;
  clerkUserId: string;
  displayName?: string;
  plpUsername?: string;
  discordUsername?: string | null;
  whatsappName: string;
  ingameNickname: string;
  ingameNicknameDisplay?: string | null;
  mobileLegendId: string;
  mlbbServer?: string;
  mlbbId?: string;
  mlbbServerId?: string;
  mainRole: string;
  secondaryRole?: string;
  currentRank: string;
  currentRankStars?: number;
  usualPlayTime?: string;
  province?: string;
  cityOrRegency?: string;
  district?: string | null;
  alreadyJoinedCommunityGroup?: "yes" | "no";
  referralName?: string | null;
  reasonToJoin?: string;
  cultureConsent?: boolean;
  memberStatus?: string | null;
  needsReviewReason?: string | null;
  rejectedReason?: string | null;
  bannedReason?: string | null;
  participationStatus: string;
  allowNotifications: boolean;
  calendarConnected: boolean;
  registrationMode: string;
  avatar?: string;
  createdAt: number;
  updatedAt: number;
};

export function ProfilePage() {
  const { user, isLoaded } = useUser();
  const clerk = useClerk();
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as ProfileRow | null | undefined;
  const updateProfile = useMutation(anyApi.profiles.updateProfile);
  const submitOnboarding = useMutation(anyApi.profiles.submitOnboarding);
  const submitReview = useMutation(anyApi.publicReviews.submit);
  const [editing, setEditing] = useState(false);
  const [profileUpdateNotice, setProfileUpdateNotice] = useState(false);
  // Phase: logout, disabled state for the "Keluar dari Akun" button.
  // Once signOut() resolves we hard-reload to /sign-up so the auth
  // gate in __root.tsx re-evaluates from scratch, avoiding stale
  // signed-in render. Errors flip the flag back so the button
  // doesn't lock up forever.
  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await clerk.signOut();
      // Hard redirect. TanStack Router state caching could otherwise
      // briefly show signed-in content. window.location is the
      // simplest guarantee for a clean transition.
      if (typeof window !== "undefined") {
        window.location.replace("/sign-up");
      }
    } catch (err) {
      // Best-effort recovery: re-enable the button so user can retry.
      setSigningOut(false);
      toast.error(extractErrorMessage(err, "Gagal keluar pak. Coba lagi sebentar."));
    }
  };
  const [loadInsights, setLoadInsights] = useState(false);
  const slowLoading = useSlowLoading(!isLoaded || profile === undefined);

  useEffect(() => {
    if (!user || !profile) return;
    if (typeof window === "undefined") return;
    const w = window as typeof window & {
      requestIdleCallback?: (cb: () => void, options?: { timeout?: number }) => number;
      cancelIdleCallback?: (id: number) => void;
    };
    if (w.requestIdleCallback) {
      const id = w.requestIdleCallback(() => setLoadInsights(true), {
        timeout: 1200,
      });
      return () => w.cancelIdleCallback?.(id);
    }
    const id = window.setTimeout(() => setLoadInsights(true), 250);
    return () => window.clearTimeout(id);
  }, [profile, user]);

  if (!isLoaded || profile === undefined) {
    if (slowLoading) {
      return (
        <main className="plp-m-page">
          <section className="plp-m-feedback plp-m-feedback--error" role="alert">
            <WarningCircle size={20} aria-hidden />
            <p className="plp-m-feedback-title">Profil belum kebaca.</p>
            <button type="button" onClick={() => window.location.reload()} className="plp-m-btn plp-m-btn--secondary">
              Refresh halaman
            </button>
          </section>
        </main>
      );
    }
    return (
      <main className="plp-m-page" aria-busy="true">
        <section className="plp-m-feedback">
          <p className="plp-m-feedback-title">Memuat profil…</p>
        </section>
      </main>
    );
  }
  if (!user || !profile) {
    return (
      <main className="plp-m-page">
        <section className="plp-m-feedback">
          <p className="plp-m-feedback-title">
            Lengkapi data member dulu, pak. Data ini dipakai admin PLP untuk verifikasi dan map
            penyebaran member.
          </p>
          <Link to="/complete-profile" className="plp-m-btn">
            Lengkapi Data Member
          </Link>
        </section>
      </main>
    );
  }

  // Member-since friendly format ("Juni 2025").
  const memberSince = profile.createdAt
    ? new Date(profile.createdAt).toLocaleDateString("id-ID", {
        month: "long",
        year: "numeric",
      })
    : "-";
  const accountLabel = user.primaryEmailAddress?.emailAddress ?? "Akun login aktif";
  // Display nickname with original casing; falls back to the legacy
  // lowercased value for rows created before ingameNicknameDisplay.
  const nickDisplay = profile.ingameNicknameDisplay?.trim() || profile.ingameNickname || "";
  const memberStatus = getCanonicalMemberStatus(profile);
  const missingVerificationFields = getMissingMemberVerificationFields({
    ...profile,
    ingameNicknameDisplay: nickDisplay,
  });
  const needsMemberUpdate = memberStatus === "needs_update";
  const display = buildProfileMemberDisplay({
    profile: { ...profile, ingameNicknameDisplay: nickDisplay },
    linkedRow: null,
  });
  const mlbbIdentity = resolveMlbbIdentity(profile);

  const statusReason = profile.needsReviewReason || profile.rejectedReason || profile.bannedReason;
  const displayName = profile.displayName?.trim() || nickDisplay;
  const roleLine = [profile.mainRole, profile.secondaryRole].filter(Boolean).join(" · ") || "-";

  if (editing) {
    // Edit mode — Pen lSqpv/lJ4Qn "Player Passport / Edit default".
    return (
      <main className="plp-m-page plp-m-passport plp-m-edit">
        <button type="button" onClick={() => setEditing(false)} className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed">
          Kembali ke Passport
        </button>
        <section className="plp-m-intro">
          <h1 className="plp-m-page-title">Edit Profil</h1>
          <p className="plp-m-body-secondary">Perbarui identitas, profil main, dan preferensi komunitas.</p>
        </section>
        <p className="plp-m-slide-meta">Tanda * berarti wajib diisi.</p>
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
                  toast.success(
                    "Perubahan profile lu sudah dikirim dan menunggu review admin.",
                  );
                } else if (memberStatus === "verified_member") {
                  toast.success("Tidak ada perubahan profile baru.");
                } else {
                  toast.success(
                    "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka.",
                  );
                }
                setEditing(false);
              }}
              submitLabel="Simpan perubahan"
              submittingLabel="Menyimpan..."
              submitErrorFallback="Gagal update profil. Coba lagi."
            />
        <button type="button" onClick={() => setEditing(false)} className="plp-m-btn plp-m-btn--secondary">
          Batal edit
        </button>
      </main>
    );
  }

  // Passport — Pen s63DSv (390) / S6r1I (1440).
  return (
    <main className="plp-m-page plp-m-passport">
      <div className="plp-m-passport-head">
        <section className="plp-m-intro">
          <h1 className="plp-m-page-title">Player Passport</h1>
          <p className="plp-m-body-secondary">Identitasmu di Pak Login Pak.</p>
        </section>
        <button type="button" onClick={() => setEditing(true)} className="plp-m-btn plp-m-passport-edit">
          Edit Profil
        </button>
      </div>

      <RouteErrorBoundary
        fallback={
          <MemberStatusNotice status={memberStatus} reason={statusReason} hasPendingProfileUpdate={profileUpdateNotice} />
        }
      >
        <PendingProfileUpdateStatusNotice
          clerkUserId={user.id}
          status={memberStatus}
          reason={statusReason}
          profileUpdateNotice={profileUpdateNotice}
        />
      </RouteErrorBoundary>
      {needsMemberUpdate ? (
        <section className="plp-m-feedback plp-m-feedback--warning">
          <p className="plp-m-feedback-title">
            Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map
            penyebaran member.
          </p>
          <p>
            {missingVerificationFields.length > 0
              ? `Masih kurang: ${missingVerificationFields.join(", ")}.`
              : "Submit ulang form terbaru biar status lu pindah ke Pending Review."}
          </p>
          <button type="button" onClick={() => setEditing(true)} className="plp-m-btn plp-m-btn--secondary">
            Update Data Member
          </button>
        </section>
      ) : null}

      {/* Passport folio — Pen ITEeH (narrow) / IJEaT (wide). */}
      <section className="plp-m-folio" aria-label="Player Passport">
        <div className="plp-m-folio-masthead">
          <span>Pak Login Pak</span>
          <span className="plp-m-folio-kicker">Member</span>
        </div>
        <hr className="plp-m-folio-rule" />
        <div className="plp-m-folio-identity">
          <button
            type="button"
            onClick={() => clerk.openUserProfile()}
            className="plp-m-folio-avatar"
            aria-label="Edit foto profil & akun"
          >
            <Avatar className="plp-m-folio-avatar-img" data-profile-avatar="true">
              {user.imageUrl && (
                <AvatarImage
                  src={user.imageUrl}
                  alt={user.fullName ?? nickDisplay}
                  className="object-cover"
                  referrerPolicy="no-referrer"
                />
              )}
              <AvatarFallback aria-label={user.fullName ?? nickDisplay} className="plp-m-folio-avatar-fallback">
                {getInitialsSafe(nickDisplay || user.fullName || "PLP")}
              </AvatarFallback>
            </Avatar>
          </button>
          <div className="plp-m-folio-names">
            <h2 className="plp-m-folio-name">{displayName}</h2>
            <p className="plp-m-folio-secondary">IGN · {display.nickname}</p>
            <MemberStatusLine status={memberStatus} />
          </div>
        </div>
        <dl className="plp-m-folio-meta">
          <div>
            <dt>Rank</dt>
            <dd className="plp-m-folio-rank">{display.rank}</dd>
          </div>
          <div>
            <dt>Role</dt>
            <dd>{roleLine}</dd>
          </div>
          <div>
            <dt>Bergabung</dt>
            <dd>{memberSince}</dd>
          </div>
        </dl>
      </section>

      {loadInsights && (
        <RouteErrorBoundary fallback={null}>
          <ProfileBadgesSection clerkUserId={user.id} />
        </RouteErrorBoundary>
      )}

      <div className="plp-m-passport-details">
        <div className="plp-m-passport-main">
          <section className="plp-m-section">
            <h2 className="plp-m-section-title">Profil main</h2>
            <dl className="plp-m-fields">
              <Row
                label="ID MLBB"
                value={formatMlbbIdentity(mlbbIdentity.mlbbId ?? display.mlbbId, mlbbIdentity.mlbbServerId)}
              />
              <Row label="Nickname MLBB" value={display.nickname} />
              <Row label="Domisili" value={`${profile.cityOrRegency ?? "-"}, ${profile.province ?? "-"}`} />
              <Row label="Biasanya login" value={profile.usualPlayTime ?? "-"} />
              <Row
                label="Mode registrasi"
                value={
                  profile.registrationMode === "solo"
                    ? "Solo Player (admin assign tim)"
                    : "Team Registration (bikin tim sendiri)"
                }
              />
              <Row
                label="Undangan turnamen"
                value={
                  profile.participationStatus === "active"
                    ? "Aktif (terima invite tournament)"
                    : "Pause (gak terima invite)"
                }
              />
            </dl>
          </section>
          <hr className="plp-m-rule" />
          <section className="plp-m-section">
            <h2 className="plp-m-section-title">Partisipasi turnamen</h2>
            <RouteErrorBoundary fallback={null}>
              <ProfileActiveTournaments />
            </RouteErrorBoundary>
            <Link to="/history" className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed">
              Buka History
            </Link>
          </section>
        </div>

        {/* Pen s0ErR "Private account". */}
        <section className="plp-m-feedback plp-m-private">
          <h2 className="plp-m-subheading">Hanya untuk akunmu</h2>
          <p className="plp-m-slide-meta">Kontak dan identitas game tidak ditampilkan di peta komunitas.</p>
          <dl className="plp-m-fields">
            <Row label="Email" value={accountLabel} />
            <Row label="Nomor WhatsApp Grup" value={display.whatsappName} />
            <Row label="Discord" value={profile.discordUsername ?? "-"} />
            {profile.plpUsername ? <Row label="Legacy username" value={profile.plpUsername} /> : null}
            <Row label="Preferensi notifikasi" value={profile.allowNotifications ? "Diizinkan di profil" : "Dimatikan"} />
          </dl>
          <button type="button" onClick={() => clerk.openUserProfile()} className="plp-m-btn plp-m-btn--secondary plp-m-btn--fixed">
            Foto & akun
          </button>
        </section>
      </div>

      <hr className="plp-m-rule" />
      <div className="plp-m-passport-support">
        {memberStatus === "verified_member" && (
          <ProfileReviewCard
            clerkUserId={user.id}
            defaultDisplayName={nickDisplay}
            defaultPublicTag={user.username?.trim() || nickDisplay}
            avatarUrl={user.imageUrl || undefined}
            submitReview={submitReview}
          />
        )}
        <section className="plp-m-section">
          <h2 className="plp-m-section-title">Bantuan akun</h2>
          <p className="plp-m-body-secondary">Cek data member lama atau hubungi admin jika ada kendala.</p>
          <RouteErrorBoundary fallback={null}>
            <MemberLinkCard
              clerkUserId={user.id}
              email={user.primaryEmailAddress?.emailAddress ?? undefined}
              username={user.username ?? undefined}
            />
          </RouteErrorBoundary>
          <RouteErrorBoundary fallback={<ProfileAdminHelpCardFallback />}>
            <ProfileAdminHelpCard />
          </RouteErrorBoundary>
          <p className="plp-m-slide-meta">Nanti kalau mau masuk lagi bisa pakai email atau username.</p>
          <button
            type="button"
            onClick={handleSignOut}
            disabled={signingOut}
            className="plp-m-btn plp-m-btn--tertiary plp-m-btn--fixed"
            aria-busy={signingOut}
          >
            {signingOut ? "Lagi keluar pak..." : "Keluar dari akun"}
          </button>
        </section>
      </div>
    </main>
  );
}

// Folio status line — Pen YRotY: accent check + label for approved members.
function MemberStatusLine({ status }: { status: string }) {
  const { Icon, label } =
    status === "verified_member"
      ? { Icon: CheckCircle, label: "Member disetujui" }
      : status === "pending_review" || status === "needs_review"
        ? { Icon: Clock, label: "Menunggu review admin" }
        : status === "needs_update"
          ? { Icon: WarningCircle, label: "Perlu update data" }
          : { Icon: Prohibit, label: "Belum disetujui" };
  return (
    <p className="plp-m-folio-status" data-status={status}>
      <Icon size={20} aria-hidden />
      {label}
    </p>
  );
}
