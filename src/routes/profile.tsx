import { createFileRoute, Link } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useUser, UserButton } from "@clerk/tanstack-react-start";
import { ArrowLeft, Pencil } from "lucide-react";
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

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl space-y-6 py-8">
        <Link
          to="/"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali
        </Link>

        <header className="flex items-start gap-4">
          {/* Clerk's avatar + account dropdown lives here now (used to
              be a floating button in the corner). Tap → manage email,
              avatar, sign out. */}
          <div className="shrink-0 pt-1">
            <UserButton />
          </div>
          <div className="min-w-0 flex-1">
            <p className="eyebrow">Akun</p>
            <h1 className="hero-display-md mt-1">Profil Lu</h1>
            <p className="mt-2 text-sm text-[var(--ink-secondary)]">
              Sign-in via{" "}
              <span className="font-semibold text-[var(--ink)]">
                {user.primaryEmailAddress?.emailAddress ?? user.id}
              </span>
              . Tap avatar lu di kiri buat ganti foto, ubah email, atau
              sign-out.
            </p>
          </div>
        </header>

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
              className="soft-button-secondary inline-flex items-center gap-2"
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
