import { createFileRoute } from "@tanstack/react-router";
import { LegacyRoomToolsRoute } from "@/features/admin/tournaments/LegacyRoomToolsPage";

export const Route = createFileRoute("/admin_/tournaments/legacy-tools")({
  validateSearch: (search: Record<string, unknown>): { room?: string } => ({
    room: typeof search.room === "string" && search.room ? search.room : undefined,
  }),
  head: () => ({ meta: [{ title: "Legacy Room Tools — Tournament Management" }] }),
  component: LegacyRoomToolsCompatibilityRoute,
});

function LegacyRoomToolsCompatibilityRoute() {
  const search = Route.useSearch();
  return <LegacyRoomToolsRoute initialRoom={search.room} />;
}
