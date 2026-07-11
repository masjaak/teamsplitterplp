export type LandingAssetImage = {
  imageUrl: string | null;
  resolvedUrl?: string | null;
  storageId?: string | null;
  originalStorageId?: string | null;
  webStorageId?: string | null;
  thumbnailStorageId?: string | null;
  originalUrl?: string | null;
  webUrl?: string | null;
  thumbnailUrl?: string | null;
  altText: string;
  caption: string | null;
  sortOrder: number;
  isActive: boolean;
};

export type LandingImageAsset = {
  slotKey: string;
  legacySlotKey?: string;
  title?: string;
  label: string;
  section?: string;
  altText: string;
  caption: string | null;
  imageUrl: string | null;
  resolvedUrl?: string | null;
  storageId?: string | null;
  originalStorageId?: string | null;
  webStorageId?: string | null;
  thumbnailStorageId?: string | null;
  originalUrl?: string | null;
  webUrl?: string | null;
  thumbnailUrl?: string | null;
  images?: LandingAssetImage[];
};

export function buildLandingAssetMap(assets: LandingImageAsset[] | undefined) {
  return (assets ?? []).reduce<Record<string, LandingImageAsset>>((acc, asset) => {
    acc[asset.slotKey] = asset;
    if (asset.legacySlotKey) acc[asset.legacySlotKey] = asset;
    return acc;
  }, {});
}

export function getLandingAssetImages(asset: LandingImageAsset | undefined): LandingAssetImage[] {
  if (!asset) return [];
  
  const rawImages: LandingAssetImage[] = [];
  
  if (asset.images && asset.images.length > 0) {
    for (const img of asset.images) {
      const url = getLandingAssetUrl(img);
      if (img.isActive && url) {
        rawImages.push({
          ...img,
          imageUrl: url,
        });
      }
    }
  }
  
  if (rawImages.length === 0) {
    const url = getLandingAssetUrl(asset);
    if (url) {
      rawImages.push({
        imageUrl: url,
        storageId: asset.storageId,
        originalStorageId: asset.originalStorageId,
        webStorageId: asset.webStorageId,
        thumbnailStorageId: asset.thumbnailStorageId,
        originalUrl: asset.originalUrl,
        webUrl: asset.webUrl,
        thumbnailUrl: asset.thumbnailUrl,
        altText: asset.altText,
        caption: asset.caption,
        sortOrder: 1,
        isActive: true,
      });
    }
  }

  const seen = new Set<string>();
  const deduplicated: LandingAssetImage[] = [];
  
  for (const img of rawImages) {
    const key = img.storageId || img.imageUrl;
    if (key && !seen.has(key)) {
      seen.add(key);
      deduplicated.push(img);
    }
  }

  return deduplicated
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 2);
}

export function getLandingAssetUrl(asset: LandingImageAsset | LandingAssetImage | undefined) {
  return asset?.imageUrl || asset?.resolvedUrl || null;
}
