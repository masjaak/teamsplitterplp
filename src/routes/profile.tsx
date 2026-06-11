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
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, UserButton } from "@clerk/tanstack-react-start";
import { ArrowLeft, Pencil, Crown, Shield, Calendar } from "lucide-react";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";

export const Route = createFileRoute("/profile")({
  head: () => ({ meta: [{ title: "Profil — Pak Login Pak" }] }),
  component: ProfilePage,
});

type ProfileRow = {
  _id: string;
  clerkUserId: string;
  whatsappName: string;
  ingameNickname: string;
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

function ProfilePage() {
  const { user, isLoaded } = useUser();
  const profile = useQuery(
    anyApi.profiles.getMyProfile,
    isLoaded && user ? { clerkUserId: user.id } : "skip",
  ) as ProfileRow | null | undefined;
  const updateProfile = useMutation(anyApi.profiles.updateProfile);
  const [editing, setEditing] = useState(false);

  if (!isLoaded || profile === undefined) {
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

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl space-y-6 py-6">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali
        </Link>

        {/* ===== Centered avatar + identity ===== */}
        <header className="flex flex-col items-center text-center">
          <div className="relative inline-flex">
            {/* Clerk's UserButton renders the avatar + opens the
                account modal on click. We wrap it so we can size it
                (via Clerk's appearance API) and overlay a pencil
                badge to signal it's editable. */}
            <div className="rounded-full ring-4 ring-[var(--surface)] shadow-xl shadow-black/10">
              <UserButton
                appearance={{
                  elements: {
                    avatarBox:
                      "h-36 w-36 sm:h-40 sm:w-40 rounded-full",
                    userButtonAvatarBox:
                      "h-36 w-36 sm:h-40 sm:w-40 rounded-full",
                  },
                }}
              />
            </div>
            <span
              className="absolute bottom-1 right-1 inline-flex h-11 w-11 items-center justify-center rounded-full border-[3px] border-[var(--surface)] bg-[var(--ink)] text-[var(--surface)] shadow-md sm:h-12 sm:w-12"
              aria-hidden
            >
              <Pencil className="h-5 w-5" />
            </span>
          </div>

          <h1 className="hero-display-md mt-4">{profile.ingameNickname}</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {profile.whatsappName} ·{" "}
            <span className="text-[var(--ink-muted)]">
              {user.primaryEmailAddress?.emailAddress ?? user.id}
            </span>
          </p>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            Tap avatar buat ganti foto, ubah email, atau sign-out.
          </p>
        </header>

        {/* ===== Stats grid ===== */}
        <section className="grid grid-cols-3 gap-2">
          <StatCard
            icon={Crown}
            label="Rank"
            value={profile.currentRank}
            colorClass="text-amber-600"
            bgClass="bg-amber-500/10"
          />
          <StatCard
            icon={Shield}
            label="Main Role"
            value={profile.mainRole}
            colorClass="text-emerald-700"
            bgClass="bg-emerald-500/10"
          />
          <StatCard
            icon={Calendar}
            label="Member"
            value={memberSince}
            colorClass="text-[var(--ink)]"
            bgClass="bg-[var(--ink)]/8"
          />
        </section>

        {/* ===== Detail card / Edit form ===== */}
        {editing ? (
          <ProfileForm
            initial={{
              whatsappName: profile.whatsappName,
              ingameNickname: profile.ingameNickname,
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
        ) : (
          <div className="soft-card space-y-4 p-6 sm:p-7">
            <Row label="Nama (WhatsApp grup)" value={profile.whatsappName} />
            <Row label="Nickname in-game" value={profile.ingameNickname} />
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
            <Row
              label="Notification"
              value={profile.allowNotifications ? "On" : "Off"}
            />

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
    </main>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex flex-col gap-0.5 sm:flex-row sm:items-baseline sm:justify-between">
      <span className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </span>
      <span className="text-sm font-semibold text-[var(--ink)] sm:text-right">
        {value}
      </span>
    </div>
  );
}

function StatCard({
  icon: Icon,
  label,
  value,
  colorClass,
  bgClass,
}: {
  icon: React.ComponentType<{ className?: string; "aria-hidden"?: boolean }>;
  label: string;
  value: string;
  colorClass: string;
  bgClass: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-3 text-center">
      <div
        className={
          "mx-auto mb-1.5 inline-flex h-9 w-9 items-center justify-center rounded-xl " +
          bgClass +
          " " +
          colorClass
        }
      >
        <Icon className="h-4 w-4" aria-hidden />
      </div>
      <p
        className="truncate text-sm font-bold text-[var(--ink)]"
        title={value}
      >
        {value}
      </p>
      <p className="mt-0.5 text-[10px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
    </div>
  );
}
