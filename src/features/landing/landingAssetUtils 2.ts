export type LandingAssetImage = {
  imageUrl: string | null;
  resolvedUrl?: string | null;
  storageId?: string | null;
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
  const images = (asset?.images ?? [])
    .map((image) => ({ ...image, imageUrl: getLandingAssetUrl(image) }))
    .filter((image) => image.isActive && image.imageUrl)
    .sort((a, b) => a.sortOrder - b.sortOrder)
    .slice(0, 2);
  if (images.length > 0) return images;
  if (!asset) return [];
  const imageUrl = getLandingAssetUrl(asset);
  return imageUrl
    ? [
        {
          imageUrl,
          altText: asset.altText,
          caption: asset.caption,
          sortOrder: 1,
          isActive: true,
        },
      ]
    : [];
}

export function getLandingAssetUrl(asset: LandingImageAsset | LandingAssetImage | undefined) {
  return asset?.imageUrl || asset?.resolvedUrl || null;
}
