// Home tab — root route. Now hosts the community landing experience
// (intro, sosmed, champion showcase, quick actions). The previous
// rooms-list moved to /jadwal where the bottom-nav points to.
//
// PortalGate wraps so admin-driven maintenance still pre-empts.

import { createFileRoute } from "@tanstack/react-router";
import { HomeTab } from "@/components/HomeTab";
import { PortalGate } from "@/components/PortalGate";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak" },
      {
        name: "description",
        content:
          "Komunitas mabar Mobile Legends Pak Login Pak — split team, atur tournament, lihat bracket, sebaran member.",
      },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return (
    <PortalGate route="homepage">
      <HomeTab />
    </PortalGate>
  );
}
