// "/" — public landing for SIGNED-OUT visitors, member Home for
// SIGNED-IN users. The root auth gate (`__root.tsx`) lets signed-out
// visitors reach this route (isPublicMarketingPath), where we branch on
// Clerk auth state. Signed-in members keep their existing Home tab.

import { createFileRoute } from "@tanstack/react-router";
import { useUser } from "@clerk/tanstack-react-start";
import { HomeTab } from "@/components/HomeTab";
import { PublicLanding } from "@/components/PublicLanding";
import { PortalGate } from "@/components/PortalGate";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak — Mabar Rapi, Turnamen Jalan" },
      {
        name: "description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      {
        property: "og:title",
        content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan",
      },
      {
        property: "og:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://pakloginpak.web.id/" },
      { property: "og:image", content: "https://pakloginpak.web.id/images/og-pakloginpak.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pak Login Pak / PLP komunitas MLBB bapak-bapak" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "Pak Login Pak — Mabar Rapi, Turnamen Jalan",
      },
      {
        name: "twitter:description",
        content:
          "Komunitas MLBB bapak-bapak untuk mabar, turnamen, team split, distribution map, history, dan announcement.",
      },
      { name: "twitter:image", content: "https://pakloginpak.web.id/images/og-pakloginpak.png" },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  const { isSignedIn, isLoaded } = useUser();

  // Signed-out (or still resolving on a public visit) → public landing.
  if (!isLoaded || !isSignedIn) {
    return <PublicLanding />;
  }

  // Signed-in member → existing Home tab (PortalGate preserved).
  return (
    <PortalGate route="homepage">
      <HomeTab />
    </PortalGate>
  );
}
