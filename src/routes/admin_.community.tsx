import { createFileRoute } from "@tanstack/react-router";
import { CommunitySettingsPage } from "@/features/admin/community/CommunitySettingsPage";

export const Route = createFileRoute("/admin_/community")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: CommunitySettingsPage,
});
