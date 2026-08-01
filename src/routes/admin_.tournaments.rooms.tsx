import { createFileRoute } from "@tanstack/react-router";
import { RoomManagementPage } from "@/features/admin/tournaments/RoomManagementPage";

export const Route = createFileRoute("/admin_/tournaments/rooms")({
  validateSearch: (search: Record<string, unknown>): { room?: string; legacy?: boolean } => ({
    room: typeof search.room === "string" && search.room ? search.room : undefined,
    legacy: search.legacy === true || search.legacy === "true" ? true : undefined,
  }),
  head: () => ({
    meta: [{ title: "Room Pendaftaran — Tournament Management" }],
  }),
  component: RoomManagementRoute,
});

function RoomManagementRoute() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RoomManagementPage
      selectedRoomKey={search.room}
      fromLegacy={search.legacy === true}
      onSelectRoom={(room) =>
        void navigate({ search: { room, legacy: search.legacy }, replace: true })
      }
    />
  );
}
