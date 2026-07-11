// "/" — public landing. It must render without waiting for Clerk,
// Convex auth, portal settings, or member profile queries.

import { createFileRoute } from "@tanstack/react-router";
import { PublicLanding } from "@/components/PublicLanding";

export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia" },
      {
        name: "description",
        content:
          "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
      },
      {
        property: "og:title",
        content: "Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia",
      },
      {
        property: "og:description",
        content:
          "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.pakloginpak.web.id/" },
      { property: "og:image", content: "https://www.pakloginpak.web.id/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pak Login Pak / PLP komunitas MLBB bapak-bapak" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia",
      },
      {
        name: "twitter:description",
        content:
          "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
      },
      {
        name: "twitter:image",
        content: "https://www.pakloginpak.web.id/og-image.png",
      },
      { name: "robots", content: "index, follow" },
    ],
    links: [
      { rel: "canonical", href: "https://www.pakloginpak.web.id/" },
    ],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return <PublicLanding />;
}
