import { ConvexError } from "convex/values";
import type { Doc, Id } from "../_generated/dataModel";

export type MerchProductDoc = Doc<"merchProducts">;

type MerchProductImageDoc = Doc<"merchProductImages">;

export type ImageRole = "cover" | "gallery";

const VALID_CATEGORIES = ["apparel", "sticker", "patch", "accessory", "other"] as const;

const VALID_STATUSES = ["in_development", "coming_soon", "available"] as const;

export const CATEGORY_LABELS: Record<string, string> = {
  apparel: "Apparel",
  sticker: "Sticker",
  patch: "Patch",
  accessory: "Accessory",
  other: "Other",
};

export function assertCategory(category: string) {
  if (!VALID_CATEGORIES.includes(category as never)) {
    throw new ConvexError(`Kategori tidak valid: ${category}`);
  }
}

export function assertStatus(status: string) {
  if (!VALID_STATUSES.includes(status as never)) {
    throw new ConvexError(`Status tidak valid: ${status}`);
  }
}

export function normalizeSlug(slug: string) {
  return slug
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9-]/g, "-")
    .replace(/-+/g, "-")
    .replace(/^-|-$/g, "");
}

export function cleanText(value: string, maxLength: number) {
  return value.replace(/\s+/g, " ").trim().slice(0, maxLength);
}

export async function assertUniqueSlug(ctx: { db: { query: Function } }, slug: string, excludeId?: Id<"merchProducts">) {
  const existing = await ctx.db
    .query("merchProducts")
    .withIndex("by_slug", (q: any) => q.eq("slug", slug))
    .unique();
  if (existing && (!excludeId || existing._id !== excludeId)) {
    throw new ConvexError("Slug sudah digunakan oleh produk lain.");
  }
}

export async function hasValidCover(ctx: any, productId: Id<"merchProducts">): Promise<boolean> {
  const cover = await ctx.db
    .query("merchProductImages")
    .withIndex("by_productId_role_sortOrder", (q: any) =>
      q.eq("productId", productId).eq("role", "cover"),
    )
    .first();
  return cover !== null;
}

export async function resolveStorageUrl(
  ctx: { storage: { getUrl: (id: Id<"_storage">) => Promise<string | null> } },
  storageId: Id<"_storage"> | undefined,
): Promise<string | null> {
  if (!storageId) return null;
  try {
    return await ctx.storage.getUrl(storageId);
  } catch {
    return null;
  }
}

export type CreateMerchProductInput = {
  adminToken: string;
  name: string;
  slug: string;
  category: string;
  status: string;
  shortDescription?: string;
  description?: string;
  story?: string;
  priceAmount?: number;
  priceLabel?: string;
  sizeLabels?: string[];
  sizeGuideText?: string;
  materials?: string;
  careInstructions?: string;
  productionNote?: string;
  sortOrder?: number;
  isVisible?: boolean;
  isFeatured?: boolean;
};
export type UpdateMerchProductInput = {
  adminToken: string;
  id: Id<"merchProducts">;
  name?: string;
  slug?: string;
  category?: string;
  status?: string;
  shortDescription?: string;
  description?: string | null;
  story?: string | null;
  priceAmount?: number | null;
  priceLabel?: string | null;
  sizeLabels?: string[] | null;
  sizeGuideText?: string | null;
  materials?: string | null;
  careInstructions?: string | null;
  productionNote?: string | null;
  sortOrder?: number;
  isVisible?: boolean;
  isFeatured?: boolean;
};
