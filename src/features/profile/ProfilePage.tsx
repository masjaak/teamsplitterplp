import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, useClerk } from "@clerk/tanstack-react-start";
import { Pencil, Crown, Shield, Calendar, LogOut } from "lucide-react";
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
  StatPill,
} from "./ProfileStatusSections";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { extractErrorMessage } from "@/lib/errors";
import { buildProfileMemberDisplay } from "@/lib/profile-member-display";
import { getInitialsSafe } from "@/lib/securityText";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCanonicalMemberStatus, getMissingMemberVerificationFields } from "@/lib/member-status";
import { formatMlbbIdentity, resolveMlbbIdentity } from "@/lib/mlbb-identity";
import { useMemberProfileQuery } from "@/lib/use-member-profile-query";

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

function formatProfileStatus(status: string): string {
  if (status === "needs_update") return "needs update";
  return status.replace(/_/g, " ");
}

export function ProfilePage() {
  const { user, isLoaded } = useUser();
  const clerk = useClerk();
  const profile = useMemberProfileQuery(user?.id, isLoaded && Boolean(user)) as
    ProfileRow | null | undefined;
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
      );
    }
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading profil...</p>
      </main>
    );
  }
  if (!user || !profile) {
    return (
      <main className="page-shell calm flex min-h-screen items-center justify-center px-4">
        <div className="soft-card w-full max-w-md p-6 text-center">
          <p className="text-sm font-semibold text-[var(--ink)]">
            Lengkapi data member dulu, pak. Data ini dipakai admin PLP untuk verifikasi dan map
            penyebaran member.
          </p>
          <Link to="/complete-profile" className="soft-button-secondary mt-4 inline-flex">
            Lengkapi Data Member
          </Link>
        </div>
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

  return (
    <main className="page-shell calm profile-v2-dossier">
      <div className="page-frame profile-v2-shell mx-auto max-w-5xl py-6">
        {/* ===== Profile card with a centered avatar =====
            Click opens Clerk's account modal for account/photo management. */}
        <section className="profile-v2-identity min-w-0 rounded-2xl border border-[var(--line)] bg-[var(--surface)] shadow-sm">
          <div className="profile-v2-avatar">
            <button
              type="button"
              onClick={() => clerk.openUserProfile()}
              className="group rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ink)]/20"
              aria-label="Edit foto profil & akun"
            >
              <div className="relative">
                {/* White ring around avatar so it pops above the card */}
                <div className="rounded-full bg-[var(--surface)] p-1.5 shadow-md ring-1 ring-[var(--line)]">
                  <Avatar className="h-24 w-24" data-profile-avatar="true">
                    {user.imageUrl && (
                      <AvatarImage
                        src={user.imageUrl}
                        alt={user.fullName ?? nickDisplay}
                        className="object-cover"
                        referrerPolicy="no-referrer"
                      />
                    )}
                    <AvatarFallback
                      aria-label={user.fullName ?? nickDisplay}
                      className="bg-[var(--surface-frame)] text-3xl font-bold text-[var(--ink-muted)]"
                    >
                      {getInitialsSafe(nickDisplay || user.fullName || "PLP")}
                    </AvatarFallback>
                  </Avatar>
                </div>
                {/* Pencil edit badge remains attached to the avatar. */}
                <span className="absolute right-1 bottom-1 inline-flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[var(--surface)] bg-[var(--ink)] text-[var(--surface)] shadow-md transition-transform group-hover:scale-110">
                  <Pencil className="h-4 w-4" />
                </span>
              </div>
            </button>
          </div>

          <header className="profile-v2-identity-copy min-w-0 text-center">
            <h1 className="min-w-0 max-w-full break-words text-xl font-bold text-[var(--ink)] sm:text-2xl">
              {nickDisplay}
            </h1>
            <p className="mt-1 min-w-0 break-words text-xs text-[var(--ink-muted)] sm:text-sm">
              Nomor WhatsApp Grup: {profile.whatsappName ?? "-"}
            </p>
            <p className="mt-1 min-w-0 break-words text-[11px] text-[var(--ink-muted)]">
              {accountLabel}
            </p>
          </header>

          {!editing ? (
            <div className="profile-v2-actions">
              <button
                type="button"
                onClick={() => setEditing(true)}
                className="soft-button-secondary inline-flex w-full items-center justify-center gap-2"
              >
                <Pencil className="h-4 w-4" /> Edit profil
              </button>
            </div>
          ) : null}

          {/* Stat row inside the card */}
          <div className="profile-v2-stats grid grid-cols-3">
            <StatPill icon={Crown} label="Rank" value={profile.currentRank ?? "-"} tone="amber" />
            <StatPill icon={Shield} label="Role" value={profile.mainRole ?? "-"} tone="emerald" />
            <StatPill icon={Calendar} label="Join" value={memberSince} tone="ink" />
          </div>
        </section>

        <div className="profile-v2-sections">
          {/* ===== Phase 9: Badge showcase (member's collection) =====
            Wrapped in a silent boundary: these add-on sections query
            newer backend functions. If staging/backend is behind and a
            query throws, the section renders nothing instead of taking
            down the whole profile page. Core profile stays usable. */}
          {loadInsights && (
            <RouteErrorBoundary fallback={null}>
              <ProfileBadgesSection clerkUserId={user.id} />
            </RouteErrorBoundary>
          )}

          {!editing && (
            <RouteErrorBoundary fallback={null}>
              <ProfileActiveTournaments />
            </RouteErrorBoundary>
          )}

          {/* ===== Detail card / Edit form ===== */}
          <div className="profile-v2-detail-stage mt-5">
            {editing ? (
              <div className="space-y-3">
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
                <button
                  type="button"
                  onClick={() => setEditing(false)}
                  className="soft-button-secondary w-full"
                >
                  Batal edit
                </button>
              </div>
            ) : (
              <div className="profile-v2-data-card soft-card space-y-4 p-6">
                <div>
                  <p className="eyebrow">Akun / Profil Mabar</p>
                  <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Update profil</h2>
                  <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                    Ganti role, rank, domisili, mode registrasi, dan data verifikasi.
                  </p>
                  <RouteErrorBoundary
                    fallback={
                      <MemberStatusNotice
                        status={memberStatus}
                        reason={
                          profile.needsReviewReason ||
                          profile.rejectedReason ||
                          profile.bannedReason
                        }
                        hasPendingProfileUpdate={profileUpdateNotice}
                      />
                    }
                  >
                    <PendingProfileUpdateStatusNotice
                      clerkUserId={user.id}
                      status={memberStatus}
                      reason={
                        profile.needsReviewReason || profile.rejectedReason || profile.bannedReason
                      }
                      profileUpdateNotice={profileUpdateNotice}
                    />
                  </RouteErrorBoundary>
                  {needsMemberUpdate ? (
                    <div className="mt-3 rounded-xl border border-sky-200 bg-sky-50 px-3 py-3 text-xs text-sky-900">
                      <p className="font-semibold">
                        Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin
                        dan map penyebaran member.
                      </p>
                      {missingVerificationFields.length > 0 ? (
                        <p className="mt-1">
                          Masih kurang: {missingVerificationFields.join(", ")}.
                        </p>
                      ) : (
                        <p className="mt-1">
                          Submit ulang form terbaru biar status lu pindah ke Pending Review.
                        </p>
                      )}
                      <button
                        type="button"
                        onClick={() => setEditing(true)}
                        className="soft-button-secondary mt-3"
                      >
                        Update Data Member
                      </button>
                    </div>
                  ) : null}
                </div>
                <Row label="Nomor WhatsApp Grup" value={display.whatsappName} />
                <Row label="Nama panggilan" value={profile.displayName ?? "-"} />
                {profile.plpUsername ? (
                  <Row label="Legacy username" value={profile.plpUsername} />
                ) : null}
                <Row label="Discord" value={profile.discordUsername ?? "-"} />
                <Row label="Nickname MLBB" value={display.nickname} />
                <Row
                  label="ID MLBB"
                  value={formatMlbbIdentity(
                    mlbbIdentity.mlbbId ?? display.mlbbId,
                    mlbbIdentity.mlbbServerId,
                  )}
                />
                <Row label="Role" value={display.role} />
                <Row label="Rank" value={display.rank} />
                <Row
                  label="Domisili"
                  value={`${profile.cityOrRegency ?? "-"}, ${profile.province ?? "-"}`}
                />
                <Row label="Jam main biasa" value={profile.usualPlayTime ?? "-"} />
                <Row label="Status verifikasi" value={formatProfileStatus(memberStatus)} />
                <Row
                  label="Mode registrasi"
                  value={
                    profile.registrationMode === "solo"
                      ? "Solo Player (admin assign tim)"
                      : "Team Registration (bikin tim sendiri)"
                  }
                />
                <Row
                  label="Status"
                  value={
                    profile.participationStatus === "active"
                      ? "Aktif (terima invite tournament)"
                      : "Pause (gak terima invite)"
                  }
                />
                <Row label="Notification" value={profile.allowNotifications ? "On" : "Off"} />
              </div>
            )}
          </div>

          {!editing && user && (
            <RouteErrorBoundary fallback={null}>
              <MemberLinkCard
                clerkUserId={user.id}
                email={user.primaryEmailAddress?.emailAddress ?? undefined}
                username={user.username ?? undefined}
              />
            </RouteErrorBoundary>
          )}

          {!editing && memberStatus === "verified_member" && (
            <ProfileReviewCard
              clerkUserId={user.id}
              defaultDisplayName={nickDisplay}
              defaultPublicTag={user.username?.trim() || nickDisplay}
              avatarUrl={user.imageUrl || undefined}
              submitReview={submitReview}
            />
          )}

          {!editing && (
            <RouteErrorBoundary fallback={<ProfileAdminHelpCardFallback />}>
              <ProfileAdminHelpCard />
            </RouteErrorBoundary>
          )}

          {/* ===== Akun (logout) =====
            Separated from the edit-profile card so it's reachable
            without mode-switching, but visually subdued, secondary
            tone, soft-card-empty background, so it doesn't compete
            with primary CTAs. Hidden during the in-form Edit mode
            since logging out mid-edit would discard unsaved input. */}
          {!editing && (
            <section className="soft-card mt-5 p-6 sm:p-7">
              <p className="eyebrow">Akun</p>
              <p className="mt-2 text-xs text-[var(--ink-secondary)]">
                Nanti kalau mau masuk lagi bisa pakai email atau username.
              </p>
              <button
                type="button"
                onClick={handleSignOut}
                disabled={signingOut}
                className="soft-button-secondary mt-4 inline-flex w-full items-center justify-center gap-2 disabled:opacity-60"
                aria-busy={signingOut}
              >
                <LogOut className="h-4 w-4" />
                {signingOut ? "Lagi keluar pak..." : "Keluar dari Akun"}
              </button>
            </section>
          )}
        </div>
      </div>
    </main>
  );
}
