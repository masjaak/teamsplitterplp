import { createFileRoute } from "@tanstack/react-router";
import { LegacyRoomToolsRoute } from "@/features/admin/tournaments/LegacyRoomToolsPage";

export const Route = createFileRoute("/admin_/tournaments/legacy")({
  head: () => ({ meta: [{ title: "Team Setup — Tournament Management" }] }),
  component: LegacyRoomToolsRoute,
});
