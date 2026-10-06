import type { Id } from "../../../../convex/_generated/dataModel";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

export type ProductSummary = {
  _id: Id<"merchProducts">;
  slug: string;
  name: string;
  category: string;
  status: string;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  showOnLanding: boolean;
  landingSortOrder: number | null;
  archivedAt: number | null;
  hasCover: boolean;
  coverUrl: string | null;
  imageCount: number;
  updatedAt: number;
  createdAt: number;
};

type ProductDetail = {
  _id: Id<"merchProducts">;
  slug: string;
  name: string;
  category: string;
  status: string;
  shortDescription: string;
  description: string | null;
  story: string | null;
  priceAmount: number | null;
  priceLabel: string | null;
  sizeLabels: string[];
  sizeGuideText: string | null;
  materials: string | null;
  careInstructions: string | null;
  productionNote: string | null;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
  images: Array<{
    _id: Id<"merchProductImages">;
    storageId: Id<"_storage">;
    url: string | null;
    role: "cover" | "gallery";
    alt: string;
    sortOrder: number;
  }>;
};

export type Summary = { total: number; visible: number; comingSoon: number; noCover: number };
