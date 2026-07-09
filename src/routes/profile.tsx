// /profile — member's profile page (view + edit).
//
// Layout: centered avatar with "edit" pencil overlay at the bottom-right
// of the frame. Tapping the avatar opens Clerk's account modal (manage
// email, photo, password, sign-out). Pencil icon is visual cue that the
// avatar is interactive.
//
// Sections below the avatar:
//   1. Display name + email
//   2. Stats grid (rank, role, member since)
//   3. Profile detail card (full row breakdown)
//   4. Edit button → swaps card for ProfileForm

import { createFileRoute, Link } from "@tanstack/react-router";
import { type FormEvent, useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, useClerk } from "@clerk/tanstack-react-start";
import {
  Pencil,
  Crown,
  Shield,
  Calendar,
  LogOut,
  MessageCircle,
  ChevronRight,
  CheckCircle2,
  Send,
} from "lucide-react";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { extractErrorMessage } from "@/lib/errors";
import { buildProfileMemberDisplay } from "@/lib/profile-member-display";
import { PUBLIC_REVIEW_ROLE_LABELS, type PublicReviewRoleLabel } from "@/lib/publicReviewRoles";
import { detectSuspiciousUserText, normalizePlainText, validateUsername } from "@/lib/securityText";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { getCanonicalMemberStatus, getMissingMemberVerificationFields } from "@/lib/member-status";

export const Route = createFileRoute("/profile")({
  head: () => ({ meta: [{ title: "Profil — Pak Login Pak" }] }),
  component: ProfilePage,
});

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

type CommunitySettings = {
  adminWhatsappNumber: string | null;
};

function ProfilePage() {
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
  // Phase: logout — disabled-state for the "Keluar dari Akun" button.
  // Once signOut() resolves we hard-reload to /sign-up so the auth
  // gate in __root.tsx re-evaluates from scratch — no risk of stale
  // signed-in render. Errors flip the flag back so the button
  // doesn't lock up forever.
  const [signingOut, setSigningOut] = useState(false);
  const handleSignOut = async () => {
    if (signingOut) return;
    setSigningOut(true);
    try {
      await clerk.signOut();
      // Hard redirect — TanStack Router state caching could otherwise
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
  const memberSince = new Date(profile.createdAt).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
  // Display nickname with original casing; falls back to the legacy
  // lowercased value for rows created before ingameNicknameDisplay.
  const nickDisplay = profile.ingameNicknameDisplay?.trim() || profile.ingameNickname;
  const memberStatus = getCanonicalMemberStatus(profile);
  const missingVerificationFields = getMissingMemberVerificationFields({
    ...profile,
    ingameNicknameDisplay: nickDisplay,
  });
  const needsMemberUpdate =
    memberStatus === "needs_update" || memberStatus === "needs_completion";
  const display = buildProfileMemberDisplay({
    profile: { ...profile, ingameNicknameDisplay: nickDisplay },
    linkedRow: null,
  });

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl py-6">
        {/* ===== Profile card with avatar overlapping top border =====
            Avatar is rendered as a raw <img> (NOT Clerk's UserButton)
            so we can fully control size — UserButton's appearance API
            ignored our overrides on mobile in some Clerk SDK versions
            and rendered at the default ~36px regardless. Click on the
            avatar opens Clerk's account modal via clerk.openUserProfile()
            for the same UX (manage email, change avatar, sign-out).

            Layout maths:
              avatar = 128px (h-32 w-32), 50% above card top edge
              card has pt-20 so name has room below avatar
              pencil = 40px (h-10 w-10), 31% of avatar — visible but proportional */}
        <section className="relative mt-16 rounded-2xl border border-[var(--line)] bg-[var(--surface)] px-5 pt-20 pb-6 shadow-sm sm:px-7 sm:pt-22 sm:pb-7">
          <button
            type="button"
            onClick={() => clerk.openUserProfile()}
            className="group absolute -top-16 left-1/2 -translate-x-1/2 rounded-full focus:outline-none focus-visible:ring-4 focus-visible:ring-[var(--ink)]/20"
            aria-label="Edit foto profil & akun"
          >
            <div className="relative">
              {/* White ring around avatar so it pops above the card */}
              <div className="rounded-full bg-[var(--surface)] p-1.5 shadow-md ring-1 ring-[var(--line)]">
                {user.imageUrl ? (
                  <img
                    src={user.imageUrl}
                    alt={user.fullName ?? nickDisplay}
                    className="h-32 w-32 rounded-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  // Fallback: initials on neutral bg.
                  <div className="flex h-32 w-32 items-center justify-center rounded-full bg-[var(--surface-frame)] text-3xl font-bold text-[var(--ink-muted)]">
                    {(profile.ingameNickname || user.fullName || "?").slice(0, 2).toUpperCase()}
                  </div>
                )}
              </div>
              {/* Pencil edit badge — sized to be visible but not overpowering. */}
              <span className="absolute right-1 bottom-1 inline-flex h-10 w-10 items-center justify-center rounded-full border-[3px] border-[var(--surface)] bg-[var(--ink)] text-[var(--surface)] shadow-md transition-transform group-hover:scale-110">
                <Pencil className="h-4 w-4" />
              </span>
            </div>
          </button>

          <header className="text-center">
            <h1 className="text-xl font-bold text-[var(--ink)] sm:text-2xl">{nickDisplay}</h1>
            <p className="mt-1 text-xs text-[var(--ink-muted)] sm:text-sm">
              {profile.whatsappName}
            </p>
            <p className="mt-1 text-[11px] text-[var(--ink-muted)]">
              {user.primaryEmailAddress?.emailAddress ?? user.id}
            </p>
          </header>

          {/* Stat row inside the card — compact pills */}
          <div className="mt-5 grid grid-cols-3 gap-2">
            <StatPill icon={Crown} label="Rank" value={profile.currentRank} tone="amber" />
            <StatPill icon={Shield} label="Role" value={profile.mainRole} tone="emerald" />
            <StatPill icon={Calendar} label="Join" value={memberSince} tone="ink" />
          </div>
        </section>

        {/* ===== Phase 9 — Badge showcase (member's collection) =====
            Wrapped in a silent boundary: these add-on sections query
            newer backend functions. If staging/backend is behind and a
            query throws, the section renders nothing instead of taking
            down the whole profile page — core profile stays usable. */}
        {loadInsights && (
          <RouteErrorBoundary fallback={null}>
            <ProfileBadgesSection clerkUserId={user.id} />
          </RouteErrorBoundary>
        )}

        {/* ===== Phase 10 — History stats ===== */}
        {loadInsights && (
          <RouteErrorBoundary fallback={null}>
            <ProfileHistorySection clerkUserId={user.id} />
          </RouteErrorBoundary>
        )}

        {/* ===== Detail card / Edit form ===== */}
        <div className="mt-5">
          {editing ? (
            <div className="space-y-3">
              <ProfileForm
                initial={{
                  displayName: profile.displayName ?? profile.whatsappName,
                  plpUsername: profile.plpUsername ?? "",
                  discordUsername: profile.discordUsername ?? "",
                  whatsappName: profile.whatsappName,
                  ingameNickname: nickDisplay,
                  mobileLegendId: profile.mobileLegendId,
                  mlbbServer: profile.mlbbServer ?? "",
                  mainRole: profile.mainRole,
                  secondaryRole: profile.secondaryRole ?? "",
                  currentRank: profile.currentRank,
                  currentRankStars: profile.currentRankStars,
                  usualPlayTime: profile.usualPlayTime ?? "",
                  province: profile.province ?? "",
                  cityOrRegency: profile.cityOrRegency ?? "",
                  district: profile.district ?? "",
                  alreadyJoinedCommunityGroup: profile.alreadyJoinedCommunityGroup ?? "no",
                  referralName: profile.referralName ?? "",
                  reasonToJoin: profile.reasonToJoin ?? "",
                  cultureConsent: profile.cultureConsent ?? false,
                  registrationMode: profile.registrationMode as "solo" | "team",
                  allowNotifications: profile.allowNotifications,
                }}
                onSubmit={async (values) => {
                  try {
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
                              mainRole: values.mainRole,
                              secondaryRole: values.secondaryRole,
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
                    setEditing(false);
                  } catch (err) {
                    toast.error(extractErrorMessage(err, "Gagal update profil."));
                    throw err;
                  }
                }}
                submitLabel="Simpan perubahan"
                submittingLabel="Menyimpan..."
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
            <div className="soft-card space-y-4 p-6 sm:p-7">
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
                        profile.needsReviewReason || profile.rejectedReason || profile.bannedReason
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
                      <p className="mt-1">Masih kurang: {missingVerificationFields.join(", ")}.</p>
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
              <Row label="Nama (WhatsApp grup)" value={display.whatsappName} />
              <Row label="Nama panggilan" value={profile.displayName ?? display.whatsappName} />
              {profile.plpUsername ? (
                <Row label="Legacy username" value={profile.plpUsername} />
              ) : null}
              <Row label="Discord" value={profile.discordUsername ?? "—"} />
              <Row label="Nickname MLBB" value={display.nickname} />
              <Row
                label="ID MLBB"
                value={`${display.mlbbId}${profile.mlbbServer ? ` (${profile.mlbbServer})` : ""}`}
              />
              <Row label="Role" value={display.role} />
              <Row label="Rank" value={display.rank} />
              <Row
                label="Domisili"
                value={`${profile.cityOrRegency ?? "—"}, ${profile.province ?? "—"}`}
              />
              <Row label="Jam main biasa" value={profile.usualPlayTime ?? "—"} />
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

              <button
                type="button"
                onClick={() => setEditing(true)}
                className="soft-button-secondary mt-2 inline-flex w-full items-center justify-center gap-2"
              >
                <Pencil className="h-4 w-4" /> Edit profil
              </button>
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
            without mode-switching, but visually subdued — secondary
            tone, soft-card-empty background — so it doesn't compete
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
    </main>
  );
}

const REVIEW_ROLE_OPTIONS = PUBLIC_REVIEW_ROLE_LABELS;

function ProfileReviewCard({
  clerkUserId,
  defaultDisplayName,
  defaultPublicTag,
  avatarUrl,
  submitReview,
}: {
  clerkUserId: string;
  defaultDisplayName: string;
  defaultPublicTag: string;
  avatarUrl?: string;
  submitReview: (args: {
    clerkUserId: string;
    displayName: string;
    publicTag?: string;
    avatarUrl?: string;
    roleLabel: string;
    reviewText: string;
    consentPublic: boolean;
  }) => Promise<{ adminStatus?: string; status?: string }>;
}) {
  const [displayName, setDisplayName] = useState(defaultDisplayName);
  const [roleLabel, setRoleLabel] = useState<PublicReviewRoleLabel>("MEMBER PLP");
  const [reviewText, setReviewText] = useState("");
  const [consentPublic, setConsentPublic] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const publicTag = normalizePublicTagForSubmit(defaultPublicTag);
  const displayNameSuspicious = detectSuspiciousUserText(displayName).suspicious;
  const reviewTextSuspicious = detectSuspiciousUserText(reviewText).suspicious;
  const hasUnsafeInput = displayNameSuspicious || reviewTextSuspicious;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting) return;
    if (hasUnsafeInput) {
      toast.error(
        "Input mengandung karakter yang tidak diizinkan. Tulis review sebagai teks biasa.",
      );
      return;
    }
    setSubmitting(true);
    try {
      const result = await submitReview({
        clerkUserId,
        displayName,
        ...(publicTag ? { publicTag } : {}),
        avatarUrl,
        roleLabel,
        reviewText,
        consentPublic,
      });
      setReviewText("");
      setConsentPublic(false);
      toast.success(
        result.adminStatus === "security_flagged"
          ? "Review masuk queue security review admin."
          : "Review terkirim dan masuk queue approval admin.",
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal kirim review."));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <section className="soft-card mt-5 p-5 sm:p-6">
      <div className="flex items-start gap-3">
        <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--ink)]/8 text-[var(--ink)]">
          <MessageCircle className="h-5 w-5" aria-hidden />
        </div>
        <div className="min-w-0">
          <p className="eyebrow">Review Publik</p>
          <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Review untuk Pak Login Pak</h2>
          <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
            Review yang disetujui bisa tampil di landing page. Email, nomor HP, dan ID MLBB tidak
            ikut disimpan di review.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="mt-5 space-y-4">
        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Display name</span>
          <input
            value={displayName}
            onChange={(event) => setDisplayName(event.target.value)}
            maxLength={40}
            className="soft-input mt-1 min-h-11 text-sm"
            aria-invalid={displayNameSuspicious}
            required
          />
          {displayNameSuspicious ? (
            <span className="mt-1 block text-xs font-semibold text-rose-700">
              Input mengandung karakter yang tidak diizinkan. Tulis nama sebagai teks biasa.
            </span>
          ) : null}
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Role label</span>
          <Select
            value={roleLabel}
            onValueChange={(value) => setRoleLabel(value as PublicReviewRoleLabel)}
          >
            <SelectTrigger className="mt-1 min-h-11 rounded-[16px] border-[var(--line-strong)] bg-[var(--surface-frame)] px-3 text-sm font-semibold text-[var(--ink)] shadow-none focus:ring-2 focus:ring-[var(--ink)]/15">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="z-[80] rounded-[18px] border-[var(--line-strong)] bg-[var(--surface)] p-1.5 text-[var(--ink)] shadow-[0_18px_45px_rgba(15,23,42,0.16)]">
              {REVIEW_ROLE_OPTIONS.map((option) => (
                <SelectItem
                  key={option}
                  value={option}
                  className="min-h-10 rounded-xl py-2 pl-3 pr-9 text-sm font-semibold leading-5 text-[var(--ink-secondary)] focus:bg-[var(--surface-frame)] focus:text-[var(--ink)] data-[state=checked]:bg-[var(--ink)]/8 data-[state=checked]:text-[var(--ink)]"
                >
                  {option}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </label>

        <label className="block">
          <span className="text-[12px] font-semibold text-[var(--ink-muted)]">Review</span>
          <textarea
            value={reviewText}
            onChange={(event) => setReviewText(event.target.value)}
            maxLength={240}
            rows={4}
            className="soft-input mt-1 min-h-28 resize-none text-sm leading-relaxed"
            placeholder="Tulis singkat aja pak..."
            aria-invalid={reviewTextSuspicious}
            required
          />
          <span className="mt-1 block text-right text-[11px] font-medium text-[var(--ink-muted)]">
            {reviewText.length}/240
          </span>
          {reviewTextSuspicious ? (
            <span className="mt-1 block text-xs font-semibold text-rose-700">
              Input mengandung karakter yang tidak diizinkan. Tulis review sebagai teks biasa.
            </span>
          ) : null}
        </label>

        <label className="flex items-start gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3.5">
          <input
            type="checkbox"
            checked={consentPublic}
            onChange={(event) => setConsentPublic(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[var(--line)] accent-[var(--action)]"
            required
          />
          <span className="text-xs leading-relaxed text-[var(--ink-secondary)]">
            Saya setuju review ini tampil di landing page PLP.
          </span>
        </label>

        <button
          type="submit"
          disabled={submitting || hasUnsafeInput}
          className="soft-button-primary inline-flex w-full items-center justify-center gap-2 disabled:opacity-60"
        >
          <Send className="h-4 w-4" />
          {submitting ? "Mengirim..." : "Kirim Review"}
        </button>
      </form>
    </section>
  );
}

function MemberStatusNotice({
  status,
  reason,
  hasPendingProfileUpdate,
}: {
  status: string;
  reason?: string | null;
  hasPendingProfileUpdate?: boolean;
}) {
  const text =
    status === "verified_member" && hasPendingProfileUpdate
      ? "Perubahan profile lu sudah dikirim dan menunggu review admin."
      : status === "verified_member"
      ? "Verified Member. Akses room dan fitur member sudah terbuka."
      : status === "needs_update"
        ? "Update data member dulu, pak. Kita butuh data terbaru buat verifikasi admin dan map penyebaran member."
      : status === "needs_completion"
        ? "Data terbaru lu belum lengkap. Lengkapi dulu sebelum masuk queue review admin."
      : status === "pending_review"
        ? "Data lu sudah masuk, pak. Admin PLP akan review dulu sebelum akses room dan fitur member dibuka."
        : status === "needs_review"
          ? reason || "Admin butuh data tambahan. Edit data lalu submit ulang."
          : reason || "Data belum bisa diapprove. Hubungi admin PLP kalau merasa ini keliru.";
  const cls =
    status === "verified_member" && hasPendingProfileUpdate
      ? "border-amber-200 bg-amber-50 text-amber-800"
      : status === "verified_member"
      ? "border-emerald-200 bg-emerald-50 text-emerald-800"
      : status === "needs_update" || status === "needs_completion"
        ? "border-sky-200 bg-sky-50 text-sky-900"
        : status === "pending_review" || status === "needs_review"
        ? "border-amber-200 bg-amber-50 text-amber-800"
        : "border-rose-200 bg-rose-50 text-rose-800";
  return <p className={"mt-3 rounded-xl border px-3 py-2 text-xs font-medium " + cls}>{text}</p>;
}

function PendingProfileUpdateStatusNotice({
  clerkUserId,
  status,
  reason,
  profileUpdateNotice,
}: {
  clerkUserId: string;
  status: string;
  reason?: string | null;
  profileUpdateNotice: boolean;
}) {
  const pendingProfileUpdate = useQuery(anyApi.profiles.getMyPendingProfileUpdate, {
    clerkUserId,
  }) as { status: "pending"; changedFields: string[]; submittedAt: number } | null | undefined;

  return (
    <MemberStatusNotice
      status={status}
      reason={reason}
      hasPendingProfileUpdate={profileUpdateNotice || pendingProfileUpdate?.status === "pending"}
    />
  );
}

function normalizePublicTagForSubmit(value: string): string | undefined {
  const plain = normalizePlainText(value, 24);
  const username = plain.startsWith("@") ? plain.slice(1) : plain;
  const valid = validateUsername(username);
  return valid.ok ? valid.value : undefined;
}

function formatProfileStatus(status: string): string {
  if (status === "needs_update") return "needs update";
  if (status === "needs_completion") return "needs completion";
  return status.replace(/_/g, " ");
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
      <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </span>
      <span className="text-sm font-semibold text-[var(--ink)] sm:text-right">{value}</span>
    </div>
  );
}

function ProfileAdminHelpCard() {
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const adminWA = settings?.adminWhatsappNumber || "";

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Bantuan</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Butuh admin, pak?</h2>
      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
        Hubungi admin kalau ada kendala akun, room, atau jadwal.
      </p>
      {adminWA ? (
        <a
          href={`https://wa.me/${adminWA.replace(/\D/g, "")}`}
          target="_blank"
          rel="noopener noreferrer"
          className="mt-4 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 transition-colors hover:bg-[var(--surface)]"
        >
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-emerald-500/15 text-emerald-700">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--ink)]">Lapor Admin</p>
            <p className="truncate text-xs text-[var(--ink-muted)]">
              Chat WhatsApp admin {adminWA}.
            </p>
          </div>
          <ChevronRight className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden />
        </a>
      ) : (
        <div className="mt-4 flex items-center gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 opacity-70">
          <div className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--ink-muted)]">
            <MessageCircle className="h-5 w-5" aria-hidden />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-sm font-semibold text-[var(--ink)]">Lapor Admin</p>
            <p className="text-xs text-[var(--ink-muted)]">Admin belum set nomor.</p>
          </div>
        </div>
      )}
    </section>
  );
}

function ProfileAdminHelpCardFallback() {
  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Bantuan</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Butuh admin, pak?</h2>
      <p className="mt-2 text-xs text-[var(--ink-secondary)]">
        Kontak admin lagi gak kebaca. Refresh halaman atau cek lagi nanti.
      </p>
    </section>
  );
}

function StatPill({
  icon: Icon,
  label,
  value,
  tone,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: string;
  tone: "amber" | "emerald" | "ink";
}) {
  const styles = {
    amber: { bg: "bg-amber-500/10", color: "text-amber-700" },
    emerald: { bg: "bg-emerald-500/10", color: "text-emerald-700" },
    ink: { bg: "bg-[var(--ink)]/8", color: "text-[var(--ink)]" },
  }[tone];
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-2.5 text-center">
      <div
        className={
          "mx-auto mb-1 inline-flex h-7 w-7 items-center justify-center rounded-lg " +
          styles.bg +
          " " +
          styles.color
        }
      >
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </div>
      <p className="truncate text-xs font-bold text-[var(--ink)]" title={value}>
        {value}
      </p>
      <p className="mt-0.5 text-[9px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phase 9 — Badge showcase (member's own collection)
// ---------------------------------------------------------------------------

function ProfileBadgesSection({ clerkUserId }: { clerkUserId: string }) {
  const badges = useQuery(anyApi.player_badges.getMyBadges, {
    clerkUserId,
  }) as
    | Array<{
        _id: string;
        label: string;
        tier: string;
        season: number | null;
        createdAt: number;
      }>
    | undefined;

  if (!badges) return null;
  if (badges.length === 0) return null;

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <div className="flex items-center gap-2">
        <span className="text-base">🏆</span>
        <h2 className="text-base font-bold text-[var(--ink)]">Badges</h2>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Achievement yang lu raih dari turney komunitas.
      </p>
      <div className="mt-4 flex flex-wrap gap-2">
        {badges.map((b) => {
          const tier = b.tier as "legendary" | "champion" | "mvp";
          const chipClass = (() => {
            switch (tier) {
              case "legendary":
                return "bg-amber-100 text-amber-900 border-amber-300";
              case "champion":
                return "bg-violet-100 text-violet-900 border-violet-300";
              case "mvp":
                return "bg-emerald-100 text-emerald-900 border-emerald-300";
              default:
                return "bg-[var(--surface-frame)] text-[var(--ink)] border-[var(--line)]";
            }
          })();
          return (
            <span
              key={b._id}
              className={
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-bold " +
                chipClass
              }
              title={`${b.label}${b.season ? ` (S${b.season})` : ""}`}
            >
              <span className="text-[10px] font-bold tracking-wider uppercase opacity-70">
                {tier}
              </span>
              <span>{b.label}</span>
            </span>
          );
        })}
      </div>
    </section>
  );
}

// ---------------------------------------------------------------------------
// Phase 10 — History stats
// ---------------------------------------------------------------------------

function ProfileHistorySection({ clerkUserId }: { clerkUserId: string }) {
  const history = useQuery(anyApi.playerHistory.getPlayerHistory, {
    clerkUserId,
  }) as
    | {
        tournamentsParticipated: number;
        tournamentsWon: number;
        rsvpYesCount: number;
        attendancePresentCount: number;
        mostPlayedRole: string | null;
      }
    | undefined;

  if (!history) return null;
  // Hide entire section if member has no history yet — empty state
  // would be more noise than info.
  if (
    history.tournamentsParticipated === 0 &&
    history.rsvpYesCount === 0 &&
    history.attendancePresentCount === 0
  ) {
    return null;
  }

  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <h2 className="text-base font-bold text-[var(--ink)]">Riwayat Mabar</h2>
      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
        Statistik turney + attendance lu di komunitas.
      </p>
      <div className="mt-4 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <HistoryPill label="Turney" value={history.tournamentsParticipated} />
        <HistoryPill label="Juara" value={history.tournamentsWon} accent />
        <HistoryPill label="RSVP" value={history.rsvpYesCount} />
        <HistoryPill label="Hadir" value={history.attendancePresentCount} />
      </div>
      {history.mostPlayedRole && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]">
          Role paling sering:{" "}
          <span className="font-bold text-[var(--ink)]">{history.mostPlayedRole}</span>
        </p>
      )}
    </section>
  );
}

function HistoryPill({ label, value, accent }: { label: string; value: number; accent?: boolean }) {
  return (
    <div
      className={
        "rounded-xl border p-3 text-center " +
        (accent
          ? "border-amber-500/40 bg-amber-50"
          : "border-[var(--line)] bg-[var(--surface-frame)]")
      }
    >
      <p
        className={
          "text-xl font-bold leading-none " + (accent ? "text-amber-700" : "text-[var(--ink)]")
        }
      >
        {value}
      </p>
      <p className="mt-1 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Phase 4 — Database Member linked summary card. Reuses the Phase 2
// getMyMemberLinkStatus query (safe shape: no phone/email/rawRow) to show
// linked / not-linked / pending / rejected states. Never overwrites the
// profile; links out to the onboarding link/claim flow.
// ---------------------------------------------------------------------------

type LinkStatus =
  | { state: "manual_profile" }
  | { state: "already_linked"; linkedRow: SafeRowView }
  | { state: "pending_claim" }
  | { state: "claim_rejected" }
  | { state: "auto_link_available" }
  | { state: "claim_candidates" };

type SafeRowView = {
  displayName: string | null;
  plpUsername: string | null;
  mlbbNickname: string | null;
  mlbbId: string | null;
  role: string | null;
  rank: string | null;
  status: string;
};

function MemberLinkCard({
  clerkUserId,
  email,
  username,
}: {
  clerkUserId: string;
  email?: string;
  username?: string;
}) {
  const status = useQuery(anyApi.memberLink.getMyMemberLinkStatus, {
    clerkUserId,
    email,
    username,
  }) as LinkStatus | undefined;

  if (status === undefined) return null;

  // Already linked → COMPACT connection status only (identity/game data
  // lives in the main profile card above; we don't duplicate the grid).
  if (status.state === "already_linked") {
    const r = status.linkedRow;
    const mlbbId = r.mlbbId?.trim();
    return (
      <section className="soft-card mt-5 p-6 sm:p-7">
        <p className="eyebrow">Database Member</p>
        <h2 className="mt-1 flex items-center gap-2 text-base font-bold text-[var(--ink)]">
          <CheckCircle2 className="h-4 w-4 text-emerald-600" /> Data Member Tersambung
        </h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Data lama PLP lu sudah nyambung ke akun ini.
        </p>
        <div className="mt-3 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <p className="text-sm font-semibold text-[var(--ink)]">
            {mlbbId ? "Tersambung via ID MLBB" : "Tersambung Database Member"}
          </p>
          {mlbbId && (
            <p className="mt-0.5 text-xs text-[var(--ink-secondary)]">ID MLBB: {mlbbId}</p>
          )}
        </div>
        <Link to="/members" className="soft-button-secondary mt-4 inline-flex">
          Lihat detail database
        </Link>
      </section>
    );
  }

  // Pending claim.
  if (status.state === "pending_claim") {
    return (
      <section className="soft-card mt-5 p-6 sm:p-7">
        <p className="eyebrow">Database Member</p>
        <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Klaim Sedang Dicek</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Klaim data member sedang dicek admin.
        </p>
      </section>
    );
  }

  // Not linked (manual / rejected / has candidates / auto-link available).
  return (
    <section className="soft-card mt-5 p-6 sm:p-7">
      <p className="eyebrow">Database Member</p>
      <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Data Member Belum Tersambung</h2>
      <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
        Kalau lu sudah pernah masuk database PLP, coba sambungkan data lama.
      </p>
      <Link to="/complete-profile" className="soft-button-secondary mt-4 inline-flex">
        Cek Data Member
      </Link>
    </section>
  );
}
