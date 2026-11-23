import type { EditorialRecord } from "./landingEditorialTypes";

// Official PLP past-event artworks, shown only as clearly labeled archive material.
// Never infer these events are currently open or published by the Admin CMS.
export const archivedActivityCards: EditorialRecord[] = [
  {
    id: "archive-sparring",
    label: "Mabar & Friendly Match",
    description: "Cari teman main, gabung room, dan mabar bareng member PLP.",
    altText: "Arsip poster Pak Sparring Pak 1 Juli 2026",
    imageUrl: new URL("./assets/sparring.webp", import.meta.url).href,
    destination: "/jadwal",
  },
  {
    id: "archive-perang-bintang",
    label: "Turnamen & Season",
    description: "Ikuti kompetisi komunitas dan lihat perjalanan tiap season.",
    altText: "Arsip poster Perang Bintang Pak Login Pak",
    imageUrl: new URL("./assets/perang-bintang.webp", import.meta.url).href,
    destination: "/turnamen",
  },
  {
    id: "archive-charity",
    label: "Kegiatan Komunitas",
    description: "Dari Charity Match sampai Ngobrol Santai, kenali program komunitas.",
    altText: "Arsip poster Charity Match PLP bersama Tim ANOMALI",
    imageUrl: new URL("./assets/charity.webp", import.meta.url).href,
    destination: "/about",
  },
];
