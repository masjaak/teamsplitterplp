import { createFileRoute } from "@tanstack/react-router";
import { MerchPage } from "@/features/merch/MerchPage";

export const Route = createFileRoute("/merch")({
  head: () => ({
    meta: [
      { title: "Merch Pak Login Pak — Official Community Merchandise" },
      {
        name: "description",
        content:
          "Lihat koleksi merchandise resmi Pak Login Pak yang sedang dan akan diproduksi untuk komunitas.",
      },
      {
        property: "og:title",
        content: "Merch Pak Login Pak — Official Community Merchandise",
      },
      {
        property: "og:description",
        content:
          "Lihat koleksi merchandise resmi Pak Login Pak yang sedang dan akan diproduksi untuk komunitas.",
      },
      { property: "og:type", content: "website" },
      { property: "og:url", content: "https://pakloginpak.web.id/merch" },
      { property: "og:image", content: "https://pakloginpak.web.id/og-image.png" },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      {
        property: "og:image:alt",
        content: "Merch Pak Login Pak — Official Community Merchandise",
      },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: "Merch Pak Login Pak — Official Community Merchandise" },
      {
        name: "twitter:description",
        content:
          "Lihat koleksi merchandise resmi Pak Login Pak yang sedang dan akan diproduksi untuk komunitas.",
      },
      { name: "robots", content: "index, follow" },
    ],
    links: [{ rel: "canonical", href: "https://pakloginpak.web.id/merch" }],
  }),
  component: MerchRoute,
});

function MerchRoute() {
  return <MerchPage />;
}
