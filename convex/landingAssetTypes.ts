import type { Id } from "./_generated/dataModel";

export type LandingAssetImage = {
  storageId: Id<"_storage">;
  imageUrl?: string;
  resolvedUrl?: string;
  alt?: string;
  caption?: string;
  sortOrder: number;
  isActive: boolean;
  createdAt: number;
  updatedAt: number;
  uploadedAt?: number;
};

export type LandingAssetRow = {
  _id: Id<"landingImageAssets">;
  slotKey: string;
  sectionKey?: string;
  slideKey?: string;
  sortOrder?: number;
  label: string;
  section?: string;
  description?: string;
  recommendedRatio?: string;
  helperText?: string;
  isRequired?: boolean;
  altText: string;
  caption?: string;
  storageId?: Id<"_storage">;
  imageUrl?: string;
  resolvedUrl?: string;
  images?: LandingAssetImage[];
  isActive: boolean;
  updatedAt: number;
  createdAt: number;
};
