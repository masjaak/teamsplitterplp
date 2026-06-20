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
      { title: "PakLoginPak — Komunitas Mobile Legends Bapak-Bapak Indonesia" },
      {
        name: "description",
        content:
          "PakLoginPak adalah komunitas Mobile Legends untuk bapak-bapak yang rutin mabar, mengadakan turnamen internal, dan punya app komunitas untuk jadwal, map member, dan update turney.",
      },
      {
        property: "og:title",
        content: "PakLoginPak — Komunitas Mobile Legends Bapak-Bapak Indonesia",
      },
      {
        property: "og:description",
        content: "Mabar, turnamen internal, map member, dan app komunitas PLP.",
      },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "PakLoginPak — Komunitas Mobile Legends Bapak-Bapak Indonesia",
      },
      {
        name: "twitter:description",
        content: "Mabar, turnamen internal, map member, dan app komunitas PLP.",
      },
      { name: "twitter:image", content: "/og-image.png" },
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
