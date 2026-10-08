import { createFileRoute } from "@tanstack/react-router";
import { ProfilePage } from "@/features/profile/ProfilePage";

export const Route = createFileRoute("/profile")({
  head: () => ({ meta: [{ title: "Profil: Pak Login Pak" }] }),
  component: ProfilePage,
});
