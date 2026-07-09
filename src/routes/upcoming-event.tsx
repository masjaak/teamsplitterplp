import { createFileRoute } from "@tanstack/react-router";
import { UpcomingEventPage } from "@/features/upcoming-events/UpcomingEventPage";

export const Route = createFileRoute("/upcoming-event")({
  head: () => ({
    meta: [
      { title: "Upcoming Event Pak Login Pak — Charity Match & Perang Bintang" },
      {
        name: "description",
        content:
          "Lihat event terbaru Pak Login Pak: Charity Match bersama Tim ANOMALI dan Perang Bintang antara champion Season 1 dan Season 2.",
      },
      {
        property: "og:title",
        content: "Upcoming Event Pak Login Pak — Charity Match & Perang Bintang",
      },
      {
        property: "og:description",
        content:
          "Lihat event terbaru Pak Login Pak: Charity Match bersama Tim ANOMALI dan Perang Bintang antara champion Season 1 dan Season 2.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://www.pakloginpak.web.id/upcoming-event" },
      { name: "twitter:card", content: "summary_large_image" },
      {
        name: "twitter:title",
        content: "Upcoming Event Pak Login Pak — Charity Match & Perang Bintang",
      },
      {
        name: "twitter:description",
        content:
          "Lihat event terbaru Pak Login Pak: Charity Match bersama Tim ANOMALI dan Perang Bintang antara champion Season 1 dan Season 2.",
      },
      { name: "robots", content: "index, follow" },
    ],
    links: [{ rel: "canonical", href: "https://www.pakloginpak.web.id/upcoming-event" }],
  }),
  component: UpcomingEventRoute,
});

function UpcomingEventRoute() {
  return <UpcomingEventPage />;
}
