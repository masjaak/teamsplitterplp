import type { EditorialRecord, PhotoStory } from "./landingEditorialTypes";

export const previewActivityCards: EditorialRecord[] = [
  {
    id: "mabar-friendly-match",
    label: "Mabar & Friendly Match",
    description: "Cari teman main, gabung room, dan mabar bareng member PLP.",
    altText: "Poster arsip Pak Sparring Pak, 1 Juli 2026",
    imageUrl: new URL("./assets/sparring.webp", import.meta.url).href,
    destination: "/jadwal",
  },
  {
    id: "turnamen-season",
    label: "Turnamen & Season",
    description:
      "Ikuti kompetisi komunitas, cek jadwal turnamen, dan lihat perjalanan tiap season.",
    altText: "Poster Perang Bintang PLP, pertandingan lintas season",
    imageUrl: new URL("./assets/perang-bintang.webp", import.meta.url).href,
    destination: "/turnamen",
  },
  {
    id: "kegiatan-komunitas",
    label: "Kegiatan Komunitas",
    description: "Dari charity sampai Ngobrol Santai, kenali kegiatan komunitas PLP.",
    altText: "Poster Charity Match PLP bersama Tim ANOMALI",
    imageUrl: new URL("./assets/charity.webp", import.meta.url).href,
    destination: "/about",
  },
];

export const previewPhotoStories: PhotoStory[] = ["A", "B", "C"].map((label) => ({
  id: `preview-${label.toLowerCase()}`,
  label: `Cerita ${label} (pratinjau)`,
  description: "Deskripsi akan mengikuti cerita yang dipublikasikan admin.",
  altText: "Foto asli anggota belum tersedia",
  imageUrl: null,
}));
