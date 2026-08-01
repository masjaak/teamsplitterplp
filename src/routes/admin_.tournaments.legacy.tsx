import { createFileRoute } from "@tanstack/react-router";
import { RoomManagementPage } from "@/features/admin/tournaments/RoomManagementPage";

export const Route = createFileRoute("/admin_/tournaments/legacy")({
  validateSearch: (search: Record<string, unknown>): { room?: string } => ({
    room: typeof search.room === "string" && search.room ? search.room : undefined,
  }),
  head: () => ({ meta: [{ title: "Room Pendaftaran — Tournament Management" }] }),
  component: LegacyRoomAliasRoute,
});

function LegacyRoomAliasRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RoomManagementPage
      selectedRoomKey={search.room}
      fromLegacy
      onSelectRoom={(room) => void navigate({ search: { room }, replace: true })}
    />
  );
}
