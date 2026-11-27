import { createFileRoute } from "@tanstack/react-router";
import { MemberMapPage } from "@/features/member-map/MemberMapPage";

// Member Map tab (Pen "06 / Community Map"). The public dashboard stays at /distribution-map.
export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Map — Pak Login Pak" }] }),
  component: MemberMapPage,
});
