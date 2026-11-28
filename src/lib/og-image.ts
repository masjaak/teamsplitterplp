// Social share image: the landing hero recomposed for 1200×630 (public/images/og-pakloginpak-hero-v3.jpg).
// Bump the file name, not a query string, when the artwork changes so crawlers refetch it.
export const PLP_OG_IMAGE = {
  url: "https://pakloginpak.web.id/images/og-pakloginpak-hero-v3.jpg",
  type: "image/jpeg",
  width: "1200",
  height: "630",
} as const;

export function plpOgImageMeta(alt: string) {
  return [
    { property: "og:image", content: PLP_OG_IMAGE.url },
    { property: "og:image:secure_url", content: PLP_OG_IMAGE.url },
    { property: "og:image:type", content: PLP_OG_IMAGE.type },
    { property: "og:image:width", content: PLP_OG_IMAGE.width },
    { property: "og:image:height", content: PLP_OG_IMAGE.height },
    { property: "og:image:alt", content: alt },
    { name: "twitter:card", content: "summary_large_image" },
    { name: "twitter:image", content: PLP_OG_IMAGE.url },
    { name: "twitter:image:alt", content: alt },
  ];
}
