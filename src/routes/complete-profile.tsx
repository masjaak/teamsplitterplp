import { createFileRoute } from "@tanstack/react-router";
import { CompleteProfilePage } from "@/features/onboarding/CompleteProfilePage";

export const Route = createFileRoute("/complete-profile")({
  head: () => ({
    meta: [{ title: "Lengkapi Profil: Pak Login Pak" }],
  }),
  component: CompleteProfilePage,
});
