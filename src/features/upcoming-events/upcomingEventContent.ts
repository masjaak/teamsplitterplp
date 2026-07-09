export type UpcomingEventTone = "warm" | "prestige";

export type UpcomingEventItem = {
  id: "charity-match" | "perang-bintang";
  title: string;
  badge: string;
  subtitle: string;
  shortCopy: string;
  description: string;
  highlights: string[];
  ctaLabel: string;
  tone: UpcomingEventTone;
  bannerSlotKey: string;
  bannerFallbackLabel: string;
  detailAnchorId: string;
};

export const UPCOMING_EVENT_PAGE_TITLE = "UPCOMING EVENT";

export const UPCOMING_EVENT_PAGE_INTRO =
  "Event spesial Pak Login Pak yang akan datang. Dari fun match santai sampai laga penuh gengsi antar champion komunitas.";

export const UPCOMING_EVENT_ITEMS: UpcomingEventItem[] = [
  {
    id: "charity-match",
    title: "CHARITY MATCH",
    badge: "FUN MATCH AMAL",
    subtitle: "Fun Match Amal Bareng Tim ANOMALI",
    shortCopy:
      "Pertandingan santai penuh kejutan, mempertemukan Tim ANOMALI dalam laga fun match untuk membawa energi positif, hiburan, dan semangat berbagi dari komunitas Pak Login Pak.",
    description:
      "Charity Match adalah fun match spesial Pak Login Pak yang menampilkan pertarungan Tim ANOMALI. Event ini dibuat untuk menghadirkan hiburan komunitas yang ringan, seru, dan tetap punya tujuan baik: membawa semangat berbagi lewat mabar.",
    highlights: [
      "Format: Fun Match / Showmatch",
      "Main Feature: Tim ANOMALI",
      "Vibe: Santai, chaos, lucu, tapi tetap kompetitif",
      "Tujuan: Hiburan komunitas + semangat amal",
      "Status: Coming Soon",
    ],
    ctaLabel: "Tunggu Info Lengkap",
    tone: "warm",
    bannerSlotKey: "upcoming_event_charity_match",
    bannerFallbackLabel: "Banner Charity Match",
    detailAnchorId: "event-charity-match",
  },
  {
    id: "perang-bintang",
    title: "PERANG BINTANG",
    badge: "CHAMPION SHOWDOWN",
    subtitle: "Season 1 Champion vs Season 2 Champion",
    shortCopy:
      "Laga gengsi antar player champion dari Season 1 dan Season 2. Satu match spesial untuk membuktikan siapa yang paling layak disebut legenda Pak Login Pak.",
    description:
      "Perang Bintang adalah pertandingan spesial antara player champion dari Pak Login Pak Season 1 dan Season 2. Ini bukan sekadar match nostalgia, tapi laga pembuktian antar generasi juara untuk menentukan siapa yang paling dominan di panggung PLP.",
    highlights: [
      "Format: Champion Showdown",
      "Match: Season 1 Champion vs Season 2 Champion",
      "Vibe: Gengsi, kompetitif, cinematic",
      "Tujuan: Legacy match antar juara PLP",
      "Status: Coming Soon",
    ],
    ctaLabel: "Lihat Roster Segera",
    tone: "prestige",
    bannerSlotKey: "upcoming_event_perang_bintang",
    bannerFallbackLabel: "Banner Perang Bintang",
    detailAnchorId: "event-perang-bintang",
  },
];
