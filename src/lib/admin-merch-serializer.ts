export type MerchDraft = {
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
};

export type MerchSerializedProduct = ReturnType<typeof buildProductPayload>;

export function buildProductPayload(draft: MerchDraft, adminToken: string) {
  return {
    adminToken,
    name: draft.name.trim(),
    slug: draft.slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, ""),
    category: draft.category,
    status: draft.status,
    shortDescription: draft.shortDescription.trim() || undefined,
    description: draft.description?.trim() || undefined,
    story: draft.story?.trim() || undefined,
    priceAmount: draft.priceAmount ?? undefined,
    priceLabel: draft.priceLabel?.trim() || undefined,
    sizeLabels: draft.sizeLabels.length > 0 ? draft.sizeLabels.map((s) => s.trim()).filter(Boolean) : undefined,
    sizeGuideText: draft.sizeGuideText?.trim() || undefined,
    materials: draft.materials?.trim() || undefined,
    careInstructions: draft.careInstructions?.trim() || undefined,
    productionNote: draft.productionNote?.trim() || undefined,
    isVisible: draft.isVisible,
    isFeatured: draft.isFeatured,
    sortOrder: draft.sortOrder,
  };
}
