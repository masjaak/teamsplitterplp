import { createFileRoute } from "@tanstack/react-router";
import { BracketRoomShell } from "@/features/admin/bracket/BracketRoomShell";
import { BracketMatchRoutePage } from "@/features/admin/bracket/BracketMatchRoutePage";

export const Route = createFileRoute("/admin_/bracket/$roomCode")({
  head: () => ({ meta: [{ title: "Bracket Match — Admin" }] }),
  component: AdminBracketRoute,
});

function AdminBracketRoute() {
  const { roomCode } = Route.useParams();
  return (
    <BracketMatchRoutePage>
      <BracketRoomShell roomCode={roomCode} />
    </BracketMatchRoutePage>
  );
}
