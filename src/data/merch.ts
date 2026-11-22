export const VALID_CATEGORIES = [
  "apparel",
  "sticker",
  "patch",
  "accessories",
  "accessory",
  "other",
] as const;
export type MerchCategory = (typeof VALID_CATEGORIES)[number];

export const VALID_STATUSES = ["coming_soon", "in_development", "preview", "available"] as const;
export type MerchStatus = (typeof VALID_STATUSES)[number];

export interface MerchImage {
  src: string;
  alt: string;
}

export interface MerchVariant {
  variantId: string;
  name: string;
  sizeLabel: string | null;
  colorLabel: string | null;
  resolvedPrice: number | null;
  sortOrder: number;
}

export interface MerchProduct {
  id: string;
  slug: string;
  name: string;
  category: MerchCategory;
  status: MerchStatus;
  shortDescription: string;
  description: string;
  story: string;
  images: MerchImage[];
  featured: boolean;
  sortOrder: number;
  price?: number;
  priceLabel?: string;
  sizes?: string[];
  sizeGuide?: string;
  variants?: MerchVariant[];
  isOrderable?: boolean;
  materials?: string;
  careInstructions?: string;
  releaseLabel?: string;
  productionNote?: string;
}

export const MERCH_PRODUCTS: MerchProduct[] = [
  {
    id: "plp-jersey-001",
    slug: "jersey-plp",
    name: "Jersey Pak Login Pak",
    category: "apparel",
    status: "in_development",
    featured: true,
    sortOrder: 1,
    shortDescription: "Jersey komunitas PLP untuk mabar dan turnamen.",
    description:
      "Jersey resmi Pak Login Pak yang dirancang untuk menemani mabar malam, turnamen internal, dan sparring komunitas. Nyaman dipakai, santai, tapi tetap siap kompetitif.",
    story:
      "Jersey ini lahir dari kebiasaan mabar bapak-bapak yang tetap solid meski sudah dipanggil anak, istri, dan bos. Jersey PLP bukan cuma atribut—ini identitas.",
    images: [
      { src: "/merch/placeholder-jersey.svg", alt: "Jersey Pak Login Pak tampak depan" },
    ],
    priceLabel: "Harga akan diumumkan",
    sizes: ["M", "L", "XL", "XXL"],
    sizeGuide: "Detail ukuran akan diumumkan sebelum pemesanan dibuka.",
    materials: "Bahan akan dikonfirmasi saat produksi.",
    productionNote: "Sedang dalam tahap produksi sampel.",
    releaseLabel: "Produksi sampel berjalan",
  },
  {
    id: "plp-kaos-001",
    slug: "kaos-plp",
    name: "Kaos Pak Login Pak",
    category: "apparel",
    status: "in_development",
    featured: false,
    sortOrder: 2,
    shortDescription: "Kaos santai PLP untuk daily wear.",
    description:
      "Kaos casual Pak Login Pak yang bisa dipakai sehari-hari. Dari nonton bareng, kumpul komunitas, sampai push rank di rumah.",
    story:
      "Inspirasi dari momen-momen santai komunitas—ngopi sambil draft pick, push rank larut malam, dan chat grup yang nggak pernah sepi.",
    images: [
      { src: "/merch/placeholder-kaos.svg", alt: "Kaos Pak Login Pak tampak depan" },
    ],
    priceLabel: "Harga akan diumumkan",
    sizes: ["M", "L", "XL", "XXL"],
    productionNote: "Sedang dalam tahap produksi sampel.",
    releaseLabel: "Produksi sampel berjalan",
  },
  {
    id: "plp-sticker-001",
    slug: "sticker-plp",
    name: "Sticker Pak Login Pak",
    category: "sticker",
    status: "coming_soon",
    featured: false,
    sortOrder: 3,
    shortDescription: "Stiker komunitas untuk laptop, botol, dan gear.",
    description:
      "Stiker vinyl Pak Login Pak. Tempel di laptop, botol minum, atau gear gaming sebagai tanda bahwa kamu bagian dari komunitas bapak-bapak yang tetap login.",
    story:
      "Dari candaan di grup yang selalu muncul—stiker PLP hadir untuk merayakan momen-momen kecil komunitas yang sering bikin ketawa.",
    images: [
      { src: "/merch/placeholder-sticker.svg", alt: "Sticker Pak Login Pak" },
    ],
    priceLabel: "Harga akan diumumkan",
    productionNote: "Desain sedang difinalisasi.",
    releaseLabel: "Segera hadir",
  },
];

export function getAllProducts(): MerchProduct[] {
  return [...MERCH_PRODUCTS].sort((a, b) => a.sortOrder - b.sortOrder);
}

export function getProductBySlug(slug: string): MerchProduct | null {
  return MERCH_PRODUCTS.find((p) => p.slug === slug) ?? null;
}

export function getFeaturedProduct(): MerchProduct | null {
  return MERCH_PRODUCTS.find((p) => p.featured) ?? MERCH_PRODUCTS[0] ?? null;
}
