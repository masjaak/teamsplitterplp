import type { FunctionReturnType } from "convex/server";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";

export type LandingAdminData = FunctionReturnType<typeof api.landingAssets.listAdmin>;
export type LandingAssetRow = LandingAdminData["sections"][number];
export type UpcomingEventSlideRow = LandingAdminData["upcomingEventSlides"][number];

export type LandingAssetGroup = { section: string; helper: string; assets: LandingAssetRow[] };

const LANDING_SECTION_COPY: Record<string, string> = {
  Hero: "Visual utama untuk first impression landing page.",
  "Upcoming Event": "Banner event untuk carousel Upcoming Event di homepage.",
  Community: "Foto dan visual komunitas yang membangun rasa kebersamaan.",
  "Mabar / Turnamen": "Asset visual untuk highlight sparring, mabar, dan momen kompetitif.",
  "PLP Apps": "Preview interface dan showcase experience aplikasi PLP.",
};

const LANDING_SECTION_ORDER = [
  "Hero",
  "Upcoming Event",
  "Community",
  "Mabar / Turnamen",
  "PLP Apps",
] as const;

// Worker slots no page renders (docs/MEDIA-SYNC.md "NO CONSUMER"); data and backend stay intact.
const NO_CONSUMER_SLOTS = new Set([
  "hero_visual",
  "tournament_visual",
  "upcoming_event_charity_match",
  "upcoming_event_perang_bintang",
]);

export function visibleLandingAssets(assets: LandingAssetRow[] | undefined) {
  return assets?.filter((asset) => !NO_CONSUMER_SLOTS.has(asset.slotKey));
}

export function groupLandingAssets(assets: LandingAssetRow[] | undefined): LandingAssetGroup[] {
  if (!assets) return [];
  const map = new Map<string, LandingAssetRow[]>();
  for (const asset of assets.filter((asset) => asset.section !== "Upcoming Event")) {
    const section = asset.section || "Landing Asset";
    if (!map.has(section)) map.set(section, []);
    map.get(section)?.push(asset);
  }
  const knownOrder = new Map<string, number>(
    LANDING_SECTION_ORDER.map((section, index) => [section, index]),
  );
  const orderedSections = [...new Set([...map.keys(), "Upcoming Event"])].sort((left, right) => {
    const leftRank = knownOrder.get(left) ?? LANDING_SECTION_ORDER.length;
    const rightRank = knownOrder.get(right) ?? LANDING_SECTION_ORDER.length;
    if (leftRank !== rightRank) return leftRank - rightRank;
    return left.localeCompare(right);
  });
  return orderedSections.map((section) => ({
    section,
    helper: LANDING_SECTION_COPY[section] ?? "Kelola asset visual pada section ini.",
    assets: map.get(section) ?? [],
  }));
}

export function readUploadedStorageId(payload: unknown): Id<"_storage"> {
  if (
    !payload ||
    typeof payload !== "object" ||
    !("storageId" in payload) ||
    typeof payload.storageId !== "string" ||
    !payload.storageId
  ) {
    throw new Error("Storage ID upload tidak tersedia.");
  }
  return payload.storageId as Id<"_storage">;
}
