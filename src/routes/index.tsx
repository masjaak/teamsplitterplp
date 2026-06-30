// "/" — public landing. It must render without waiting for Clerk,
// Convex auth, portal settings, or member profile queries.

import { createFileRoute } from "@tanstack/react-router";
import { PublicLanding } from "@/components/PublicLanding";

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
      { property: "og:image", content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2" },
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
      {
        name: "twitter:image",
        content: "https://pakloginpak.web.id/images/og-pakloginpak.png?v=2",
      },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return <PublicLanding />;
}
