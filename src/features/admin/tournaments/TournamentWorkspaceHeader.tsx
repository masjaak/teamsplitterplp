import { AdminPageHeader } from "@/features/admin/shared/AdminPage";
import { formatLabel } from "./TournamentListModel";

/** V01.1 workspace title: event name, then the room and competition it runs as. */
export function TournamentWorkspaceHeader({
  name,
  roomCode,
  roomTitle,
  participantMode,
  formatPreset,
}: {
  name: string;
  roomCode: string;
  roomTitle: string;
  participantMode: "individual" | "team";
  formatPreset: string;
}) {
  const type = participantMode === "team" ? "5v5" : "1vs1";
  return (
    <AdminPageHeader
      title={name}
      description={`Room ${roomCode} · ${roomTitle} · ${type} · ${formatLabel(formatPreset)}`}
    />
  );
}
