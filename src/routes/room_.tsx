import { createFileRoute, Navigate } from "@tanstack/react-router";

export const ROOM_ALIAS_NAVIGATION = {
  to: "/jadwal",
  search: true,
  replace: true,
} as const;

export const Route = createFileRoute("/room_")({
  component: RoomAliasRedirect,
});

function RoomAliasRedirect() {
  return <Navigate {...ROOM_ALIAS_NAVIGATION} />;
}
