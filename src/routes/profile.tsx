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
import { useEffect, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, useClerk } from "@clerk/tanstack-react-start";
import {
  ArrowLeft,
  Pencil,
  Crown,
  Shield,
  Calendar,
  LogOut,
  MessageCircle,
  ChevronRight,
} from "lucide-react";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/profile")({
  head: () => ({ meta: [{ title: "Profil — Pak Login Pak" }] }),
  component: ProfilePage,
});

type ProfileRow = {
  _id: string;
  clerkUserId: string;
  whatsappName: string;
  ingameNickname: string;
  ingameNicknameDisplay?: string | null;
  mobileLegendId: string;
  mainRole: string;
  secondaryRole?: string;
  currentRank: string;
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
  const settings = useQuery(anyApi.community.getCommunitySettings, {}) as
    | CommunitySettings
    | null
    | undefined;
  const updateProfile = useMutation(anyApi.profiles.updateProfile);
  const [editing, setEditing] = useState(false);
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
            <p className="text-sm text-[var(--ink-secondary)]">Profil belum kebaca dari staging.</p>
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
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Profil belum dibuat.</p>
      </main>
    );
  }

  // Member-since friendly format ("Juni 2025").
  const memberSince = new Date(profile.createdAt).toLocaleDateString("id-ID", {
    month: "long",
    year: "numeric",
  });
  const adminWA = settings?.adminWhatsappNumber || "";
  // Display nickname with original casing; falls back to the legacy
  // lowercased value for rows created before ingameNicknameDisplay.
  const nickDisplay = profile.ingameNicknameDisplay?.trim() || profile.ingameNickname;

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl py-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali
        </Link>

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
            <h1 className="text-xl font-bold text-[var(--ink)] sm:text-2xl">
              {nickDisplay}
            </h1>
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
                  whatsappName: profile.whatsappName,
                  ingameNickname: nickDisplay,
                  mobileLegendId: profile.mobileLegendId,
                  mainRole: profile.mainRole,
                  secondaryRole: profile.secondaryRole ?? "",
                  currentRank: profile.currentRank,
                  registrationMode: profile.registrationMode as "solo" | "team",
                  allowNotifications: profile.allowNotifications,
                }}
                onSubmit={async (values) => {
                  try {
                    await updateProfile({
                      clerkUserId: user.id,
                      patch: {
                        whatsappName: values.whatsappName,
                        ingameNickname: values.ingameNickname,
                        mobileLegendId: values.mobileLegendId,
                        mainRole: values.mainRole,
                        secondaryRole: values.secondaryRole,
                        currentRank: values.currentRank,
                        registrationMode: values.registrationMode,
                        allowNotifications: values.allowNotifications,
                      },
                    });
                    toast.success("Profil di-update.");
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
                  Ganti role, rank, mode registrasi, dan data mabar.
                </p>
              </div>
              <Row label="Nama (WhatsApp grup)" value={profile.whatsappName} />
              <Row label="Nickname in-game" value={nickDisplay} />
              <Row label="Mobile Legends ID" value={profile.mobileLegendId} />
              <Row
                label="Role"
                value={
                  profile.secondaryRole
                    ? `${profile.mainRole} · ${profile.secondaryRole}`
                    : profile.mainRole
                }
              />
              <Row label="Rank" value={profile.currentRank} />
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
              profileNickname={nickDisplay}
              profileMlbbId={profile.mobileLegendId}
              profileRole={[profile.mainRole, profile.secondaryRole]
                .filter((v) => v && v.trim())
                .join(" / ")}
              profileRank={profile.currentRank}
            />
          </RouteErrorBoundary>
        )}

        {!editing && (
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
  profileNickname,
  profileMlbbId,
  profileRole,
  profileRank,
}: {
  clerkUserId: string;
  email?: string;
  username?: string;
  profileNickname?: string;
  profileMlbbId?: string;
  profileRole?: string;
  profileRank?: string;
}) {
  const status = useQuery(anyApi.memberLink.getMyMemberLinkStatus, {
    clerkUserId,
    email,
    username,
  }) as LinkStatus | undefined;

  if (status === undefined) return null;

  // Already linked → show safe summary, filling any gaps in the linked
  // row with the user's own profile values (so ID/nickname/role/rank
  // never show "—" when we actually know them).
  if (status.state === "already_linked") {
    const r = status.linkedRow;
    const orDash = (...vals: Array<string | null | undefined>) => {
      for (const v of vals) {
        const t = v?.trim();
        if (t) return t;
      }
      return "—";
    };
    const rows: Array<[string, string]> = [
      // Nickname: prefer the user's profile nickname, fall back to row.
      ["Nickname MLBB", orDash(profileNickname, r.mlbbNickname)],
      // ID MLBB: prefer the linked database id, fall back to profile.
      ["ID MLBB", orDash(r.mlbbId, profileMlbbId)],
      ["Role", orDash(r.role, profileRole)],
      ["Rank", orDash(r.rank, profileRank)],
    ];
    return (
      <section className="soft-card mt-5 p-6 sm:p-7">
        <p className="eyebrow">Database Member</p>
        <h2 className="mt-1 text-base font-bold text-[var(--ink)]">Data Member Tersambung</h2>
        <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
          Data lama PLP lu sudah nyambung ke akun ini.
        </p>
        <div className="mt-4 grid grid-cols-2 gap-3">
          {rows.map(([label, value]) => (
            <div
              key={label}
              className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
            >
              <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">
                {label}
              </p>
              <p className="mt-0.5 text-sm font-semibold text-[var(--ink)]">{value}</p>
            </div>
          ))}
        </div>
        <Link to="/members" className="soft-button-secondary mt-4 inline-flex">
          Lihat Data Member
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
