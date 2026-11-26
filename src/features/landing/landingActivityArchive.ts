import type { EditorialRecord } from "./landingEditorialTypes";

// Genuine PLP archive posters and evergreen program links.
// This is navigation/editorial content, NOT a claim of a scheduled or published CMS event.
// A published Activity CMS collection, when supplied, always replaces this fallback.
export const publishedActivityArchive: EditorialRecord[] = [
  {
    id: "archive-friendly-match",
    label: "Mabar & Friendly Match",
    description: "Arsip Pak Sparring Pak. Cari room dan jadwal mabar PLP terbaru.",
    altText: "Arsip poster Pak Sparring Pak, 1 Juli 2026",
    imageUrl: new URL("./assets/sparring.webp", import.meta.url).href,
    destination: "/jadwal",
  },
  {
    id: "archive-tournament",
    label: "Turnamen & Season",
    description: "Arsip Perang Bintang PLP. Ikuti perjalanan kompetisi komunitas.",
    altText: "Poster arsip Perang Bintang PLP",
    imageUrl: new URL("./assets/perang-bintang.webp", import.meta.url).href,
    destination: "/turnamen",
  },
  {
    id: "archive-community",
    label: "Kegiatan Komunitas",
    description: "Arsip Charity Match dan Ngobrol Santai bersama komunitas PLP.",
    altText: "Poster arsip Charity Match PLP bersama Tim Anomali",
    imageUrl: new URL("./assets/charity.webp", import.meta.url).href,
    destination: "/about",
  },
];
