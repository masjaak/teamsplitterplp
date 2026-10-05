import { extractErrorMessage, getDomainErrorCode } from "@/lib/errors";
import type { CommunityImageUploadProgressStage } from "@/lib/community-image-upload";

export const SOSMED_PLATFORMS = [
  { id: "discord", label: "Discord" },
  { id: "instagram", label: "Instagram" },
  { id: "threads", label: "Threads" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
] as const;

export type SosmedEntry = { platform: string; username: string; url: string };

export type AdminUpcomingEventSlide = {
  id: string;
  title: string;
  subtitle: string | null;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  badge: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  startsAt: number | null;
  endsAt: number | null;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
  warning: string | null;
  updatedAt: number;
};

export type Season3UploadDiagnosticStage =
  | "IDLE"
  | "FILE_SELECTED"
  | CommunityImageUploadProgressStage
  | "UPDATE_MUTATION_STARTED"
  | "UPDATE_MUTATION_SUCCESS"
  | "UPDATE_MUTATION_FAILED"
  | "ADMIN_READBACK_SUCCESS"
  | "ADMIN_READBACK_FAILED"
  | "COMPLETE";

export type Season3UploadDiagnostic = {
  stage: Season3UploadDiagnosticStage;
  errorMessage: string | null;
  showcaseId: string | null;
  imageStorageIdExists: boolean;
  baselineUpdatedAt: number | null;
};

export type Season3RefreshProof = { showcaseId: string; baselineUpdatedAt: number };

export const SEASON_3_REFRESH_PROOF_KEY = "plp-season-3-banner-refresh-proof";

export function isSeason3Showcase(slide: AdminChampionShowcaseSlide): boolean {
  return /\bseason\s*3\b/i.test(slide.seasonLabel);
}

export function readSeason3RefreshProof(): Season3RefreshProof | null {
  try {
    const value: unknown = JSON.parse(sessionStorage.getItem(SEASON_3_REFRESH_PROOF_KEY) ?? "null");
    if (
      value &&
      typeof value === "object" &&
      "showcaseId" in value &&
      typeof value.showcaseId === "string" &&
      "baselineUpdatedAt" in value &&
      typeof value.baselineUpdatedAt === "number"
    ) {
      return { showcaseId: value.showcaseId, baselineUpdatedAt: value.baselineUpdatedAt };
    }
  } catch {
    // Ignore invalid or unavailable session storage.
  }
  return null;
}

export function safeDiagnosticError(
  error: unknown,
  fallback: string,
  role: string | null,
  hasCommunitySettings: boolean,
): string {
  const message = extractErrorMessage(error, fallback)
    .replace(/https?:\/\/\S+/gi, "[URL redacted]")
    .replace(/\bBearer\s+\S+/gi, "Bearer [redacted]")
    .replace(/(adminToken|token|secret|key)\s*[:=]\s*[^\s,;]+/gi, "$1=[redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\b/g, "[token redacted]")
    .slice(0, 180);
  const code = getDomainErrorCode(error);
  return `${code ? `${code}: ` : ""}${message} (role=${role ?? "unknown"}; community_settings=${hasCommunitySettings ? "YES" : "NO"})`;
}

export type AdminChampionShowcaseSlide = {
  id: string;
  seasonLabel: string;
  title: string;
  subtitle: string | null;
  championTeamName: string;
  imageUrl: string | null;
  mobileImageUrl: string | null;
  ctaLabel: string | null;
  ctaHref: string | null;
  isActive: boolean;
  sortOrder: number;
  hasImage: boolean;
  willAppearOnHomepage: boolean;
  warning: string | null;
  updatedAt: number;
  hasImageStorageId: boolean;
};

export type SettingsResponse = {
  heroImageUrl: string | null;
  introText: string | null;
  sosmedLinks: SosmedEntry[];
  adminWhatsappNumber: string | null;
  championPhotoUrl: string | null;
  championTeamName: string | null;
  championCaption: string | null;
  upcomingEvents: AdminUpcomingEventSlide[];
  championShowcases: AdminChampionShowcaseSlide[];
};

export type PartialSettingsResponse = Partial<SettingsResponse> | null | undefined;
export type CommunityFormProps = {
  diagnosticsEnabled?: boolean;
  adminRole?: string | null;
  canCommunitySettings?: boolean;
};

const EMPTY_SETTINGS: SettingsResponse = {
  heroImageUrl: null,
  introText: null,
  sosmedLinks: [],
  adminWhatsappNumber: null,
  championPhotoUrl: null,
  championTeamName: null,
  championCaption: null,
  upcomingEvents: [],
  championShowcases: [],
};

function getOptionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function normalizeSosmedLinks(input: unknown): SosmedEntry[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const platform = getOptionalString((entry as SosmedEntry).platform);
    const username = getOptionalString((entry as SosmedEntry).username);
    const url = getOptionalString((entry as SosmedEntry).url);
    if (!platform || username === null || url === null) return [];
    return [{ platform, username, url }];
  });
}

function normalizeUpcomingSlides(input: unknown): AdminUpcomingEventSlide[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const slide = entry as Partial<AdminUpcomingEventSlide>;
    return [
      {
        id: getOptionalString(slide.id) ?? `legacy-upcoming-${index + 1}`,
        title: getOptionalString(slide.title) ?? "",
        subtitle: getOptionalString(slide.subtitle),
        imageUrl: getOptionalString(slide.imageUrl),
        mobileImageUrl: getOptionalString(slide.mobileImageUrl),
        badge: getOptionalString(slide.badge),
        ctaLabel: getOptionalString(slide.ctaLabel),
        ctaHref: getOptionalString(slide.ctaHref),
        isActive: slide.isActive === true,
        sortOrder: typeof slide.sortOrder === "number" ? slide.sortOrder : index + 1,
        startsAt: typeof slide.startsAt === "number" ? slide.startsAt : null,
        endsAt: typeof slide.endsAt === "number" ? slide.endsAt : null,
        hasImage: slide.hasImage === true,
        willAppearOnHomepage: slide.willAppearOnHomepage === true,
        warning: getOptionalString(slide.warning),
        updatedAt: typeof slide.updatedAt === "number" ? slide.updatedAt : 0,
      },
    ];
  });
}

function normalizeChampionSlides(input: unknown): AdminChampionShowcaseSlide[] {
  if (!Array.isArray(input)) return [];
  return input.flatMap((entry, index) => {
    if (!entry || typeof entry !== "object") return [];
    const slide = entry as Partial<AdminChampionShowcaseSlide>;
    return [
      {
        id: getOptionalString(slide.id) ?? `legacy-champion-${index + 1}`,
        seasonLabel: getOptionalString(slide.seasonLabel) ?? "",
        title: getOptionalString(slide.title) ?? "",
        subtitle: getOptionalString(slide.subtitle),
        championTeamName: getOptionalString(slide.championTeamName) ?? "",
        imageUrl: getOptionalString(slide.imageUrl),
        mobileImageUrl: getOptionalString(slide.mobileImageUrl),
        ctaLabel: getOptionalString(slide.ctaLabel),
        ctaHref: getOptionalString(slide.ctaHref),
        isActive: slide.isActive === true,
        sortOrder: typeof slide.sortOrder === "number" ? slide.sortOrder : index + 1,
        hasImage: slide.hasImage === true,
        willAppearOnHomepage: slide.willAppearOnHomepage === true,
        warning: getOptionalString(slide.warning),
        updatedAt: typeof slide.updatedAt === "number" ? slide.updatedAt : 0,
        hasImageStorageId: slide.hasImageStorageId === true,
      },
    ];
  });
}

export function normalizeSettingsResponse(value: PartialSettingsResponse): SettingsResponse | undefined {
  if (value === undefined) return undefined;
  const settings = value ?? {};
  return {
    ...EMPTY_SETTINGS,
    heroImageUrl: getOptionalString(settings.heroImageUrl),
    introText: getOptionalString(settings.introText),
    sosmedLinks: normalizeSosmedLinks(settings.sosmedLinks),
    adminWhatsappNumber: getOptionalString(settings.adminWhatsappNumber),
    championPhotoUrl: getOptionalString(settings.championPhotoUrl),
    championTeamName: getOptionalString(settings.championTeamName),
    championCaption: getOptionalString(settings.championCaption),
    upcomingEvents: normalizeUpcomingSlides(settings.upcomingEvents),
    championShowcases: normalizeChampionSlides(settings.championShowcases),
  };
}
