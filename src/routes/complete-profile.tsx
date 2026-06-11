import { createFileRoute } from "@tanstack/react-router";
import { useMutation } from "convex/react";
import { anyApi } from "convex/server";
import { useUser } from "@clerk/tanstack-react-start";
import { toast } from "sonner";
import { ProfileForm } from "@/components/ProfileForm";
import { extractErrorMessage } from "@/lib/errors";

export const Route = createFileRoute("/complete-profile")({
  head: () => ({
    meta: [{ title: "Lengkapi Profil — Pak Login Pak" }],
  }),
  component: CompleteProfile,
});

function CompleteProfile() {
  const { user, isLoaded } = useUser();
  const createProfile = useMutation(anyApi.profiles.createProfile);

  if (!isLoaded || !user) {
    return (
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
                window.location.replace("/");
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
