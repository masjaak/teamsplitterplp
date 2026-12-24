import { createFileRoute, Navigate } from "@tanstack/react-router";

export const Route = createFileRoute("/room/$roomCode_/bracket")({
  component: RoomBracketRedirect,
});

// Old share URL: the room page is the single Event Hub and shows every published bracket,
// legacy rooms included.
function RoomBracketRedirect() {
  const { roomCode } = Route.useParams();
  return <Navigate to="/room/$roomCode" params={{ roomCode }} replace />;
}
