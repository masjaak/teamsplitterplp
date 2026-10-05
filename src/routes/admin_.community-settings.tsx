import { createFileRoute } from "@tanstack/react-router";
import { CommunitySettingsPage } from "@/features/admin/community/CommunitySettingsPage";

export const Route = createFileRoute("/admin_/community-settings")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: CommunitySettingsPage,
});
