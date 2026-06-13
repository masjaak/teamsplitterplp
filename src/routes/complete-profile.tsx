import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/complete-profile")({
  head: () => ({
    meta: [{ title: "Lengkapi Profil — Pak Login Pak" }],
  }),
  component: CompleteProfile,
});

function CompleteProfile() {
  const { user, isLoaded } = useUser();
  const createProfile = useMutation(anyApi.profiles.createProfile);
  const slowLoading = useSlowLoading(!isLoaded || !user);
  const redirectTo = getSafeRedirectTo();

  if (!isLoaded || !user) {
    return slowLoading ? (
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
    ) : (
      <main className="page-shell calm flex min-h-screen items-center justify-center">
        <p className="text-sm text-[var(--ink-muted)]">Loading...</p>
      </main>
    );
  }

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-xl py-10">
        <header className="mb-8 text-center">
          <p className="eyebrow">Pak Login Pak</p>
          <h1 className="hero-display-md mt-1">Lengkapi Profil</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Sekali isi, dipake terus buat semua tournament. Lu udah login sebagai{" "}
            <span className="font-semibold text-[var(--ink)]">
              {user.primaryEmailAddress?.emailAddress ?? user.id}
            </span>
            .
          </p>
        </header>

        <ProfileForm
          initial={{
            whatsappName: user.fullName ?? user.firstName ?? "",
          }}
          onSubmit={async (values) => {
            try {
              await createProfile({
                clerkUserId: user.id,
                whatsappName: values.whatsappName,
                ingameNickname: values.ingameNickname,
                mobileLegendId: values.mobileLegendId,
                mainRole: values.mainRole,
                secondaryRole: values.secondaryRole || undefined,
                currentRank: values.currentRank,
                registrationMode: values.registrationMode,
                allowNotifications: values.allowNotifications,
                avatar: user.imageUrl || undefined,
              });
              toast.success("Profil saved! Welcome aboard 🎉");
              if (typeof window !== "undefined") {
                window.location.replace(redirectTo);
              }
            } catch (err) {
              toast.error(extractErrorMessage(err, "Gagal save profil."));
              throw err;
            }
          }}
          submitLabel="Selesai, masuk dashboard"
        />
      </div>
    </main>
  );
}

function getSafeRedirectTo() {
  if (typeof window === "undefined") return "/";
  const value = new URLSearchParams(window.location.search).get("redirectTo");
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
  return value;
}
