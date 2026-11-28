// "/" — public landing. It must render without waiting for Clerk,
// Convex auth, portal settings, or member profile queries.

import { createFileRoute } from "@tanstack/react-router";
import { PublicLanding } from "@/components/PublicLanding";
import { plpOgImageMeta } from "@/lib/og-image";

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
      { property: "og:url", content: "https://pakloginpak.web.id/" },
      ...plpOgImageMeta("Pak Login Pak / PLP komunitas MLBB bapak-bapak"),
      {
        name: "twitter:title",
        content: "Pak Login Pak — Komunitas Mobile Legends Bapak-Bapak Indonesia",
      },
      {
        name: "twitter:description",
        content:
          "Pak Login Pak adalah komunitas Mobile Legends untuk bapak-bapak yang ingin mabar rapi, ikut turnamen komunitas, cari teman push rank malam, dan menikmati esports dengan suasana dewasa, santai, tapi tetap kompetitif.",
      },
      { name: "robots", content: "index, follow" },
    ],
    links: [{ rel: "canonical", href: "https://pakloginpak.web.id/" }],
  }),
  component: HomeRoute,
});

function HomeRoute() {
  return <PublicLanding />;
}
