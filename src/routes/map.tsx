import { createFileRoute, Navigate } from "@tanstack/react-router";

export const MAP_LEGACY_NAVIGATION = {
  to: "/distribution-map",
  replace: true,
} as const;

export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Member Distribution — Team Splitter" }] }),
  component: LegacyMapRedirect,
});

function LegacyMapRedirect() {
  return <Navigate {...MAP_LEGACY_NAVIGATION} />;
}
