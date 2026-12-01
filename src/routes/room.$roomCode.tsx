import { createFileRoute } from "@tanstack/react-router";
import { RoomRegistrationPage } from "@/features/room/RoomRegistrationPage";

export const Route = createFileRoute("/room/$roomCode")({
  head: () => ({
    meta: [
      { title: "Form Mabar — Pak Login Pak" },
      {
        name: "description",
        content: "Form pendaftaran mabar Pak Login Pak.",
      },
    ],
  }),
  component: RoomRegistrationRoute,
});

function RoomRegistrationRoute() {
  const { roomCode } = Route.useParams();
  return (
    <div className="plp-m-scope">
      <RoomRegistrationPage roomCode={roomCode} />
    </div>
  );
}
