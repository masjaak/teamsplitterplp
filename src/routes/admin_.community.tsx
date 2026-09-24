import { createFileRoute } from "@tanstack/react-router";
import {
  cloneElement,
  isValidElement,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactElement,
  type ReactNode,
} from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../convex/_generated/api";
import { toast } from "sonner";
import {
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  CalendarClock,
  Crown,
  Eye,
  EyeOff,
  Image as ImgIcon,
  Link as LinkIcon,
  Plus,
  Trash2,
  Upload,
} from "lucide-react";
import { extractErrorMessage, getDomainErrorCode } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { hasAdminCapability, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import {
  logCommunityImageUploadStep,
  uploadCommunityImage,
  type CommunityImageUploadProgressStage,
} from "@/lib/community-image-upload";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/admin_/community")({
  head: () => ({ meta: [{ title: "Community Settings — Admin" }] }),
  component: AdminCommunityRoute,
});

const SOSMED_PLATFORMS = [
  { id: "discord", label: "Discord" },
  { id: "instagram", label: "Instagram" },
  { id: "threads", label: "Threads" },
  { id: "youtube", label: "YouTube" },
  { id: "tiktok", label: "TikTok" },
] as const;

type SosmedEntry = { platform: string; username: string; url: string };

type AdminUpcomingEventSlide = {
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

type Season3UploadDiagnosticStage =
  | "IDLE"
  | "FILE_SELECTED"
  | CommunityImageUploadProgressStage
  | "UPDATE_MUTATION_STARTED"
  | "UPDATE_MUTATION_SUCCESS"
  | "UPDATE_MUTATION_FAILED"
  | "ADMIN_READBACK_SUCCESS"
  | "ADMIN_READBACK_FAILED"
  | "COMPLETE";

type Season3UploadDiagnostic = {
  stage: Season3UploadDiagnosticStage;
  errorMessage: string | null;
  showcaseId: string | null;
  imageStorageIdExists: boolean;
  baselineUpdatedAt: number | null;
};

type Season3RefreshProof = { showcaseId: string; baselineUpdatedAt: number };

const SEASON_3_REFRESH_PROOF_KEY = "plp-season-3-banner-refresh-proof";

function isSeason3Showcase(slide: AdminChampionShowcaseSlide): boolean {
  return /\bseason\s*3\b/i.test(slide.seasonLabel);
}

function readSeason3RefreshProof(): Season3RefreshProof | null {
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

function safeDiagnosticError(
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

type AdminChampionShowcaseSlide = {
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

type SettingsResponse = {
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

type PartialSettingsResponse = Partial<SettingsResponse> | null | undefined;
type CommunityFormProps = {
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

function normalizeSettingsResponse(value: PartialSettingsResponse): SettingsResponse | undefined {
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

export function useAdminRouteUnlockState() {
  const [unlocked, setUnlocked] = useState<boolean | null>(null);

  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    recheck();
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  return { unlocked, unlock: () => setUnlocked(true) };
}

export function AdminSessionCheckingState({ pageTitle }: { pageTitle: string }) {
  return (
    <div className="mx-auto max-w-xl px-4 py-6">
      <div className="soft-card p-5 sm:p-6">
        <p className="eyebrow">Admin</p>
        <h1 className="hero-display-sm mt-1">{pageTitle}</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">Lagi cek sesi admin…</p>
      </div>
    </div>
  );
}

function AdminCommunityRoute() {
  const { unlocked, unlock } = useAdminRouteUnlockState();

  if (unlocked === null) {
    return <AdminSessionCheckingState pageTitle="Community Settings" />;
  }

  if (!unlocked) {
    return <AdminLoginGate pageTitle="Community Settings" onUnlock={unlock} />;
  }

  return (
    <AdminShell currentPath="/admin/community-settings">
      <CommunitySettingsAccessGate>
        <CommunityForm />
      </CommunitySettingsAccessGate>
    </AdminShell>
  );
}

export function CommunitySettingsAccessGate({ children }: { children: ReactNode }) {
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const access = useQuery(api.auth.getCurrentAdminAccess, adminToken ? { adminToken } : "skip") as
    | AdminAccessSnapshot
    | null
    | undefined;

  useEffect(() => {
    if (access === undefined) return;
    const allowed = hasAdminCapability(access, "community_settings");
    logCommunityImageUploadStep(
      "capability",
      allowed ? "PASS" : "FAIL",
      allowed
        ? access?.role === "superadmin"
          ? "SUPERADMIN_COMMUNITY_SETTINGS_ALLOWED"
          : "COMMUNITY_SETTINGS_PERMISSION_PRESENT"
        : "COMMUNITY_SETTINGS_PERMISSION_MISSING",
      allowed ? undefined : "Community Settings permission is not available.",
    );
  }, [access]);

  if (access === undefined) return <AdminSessionCheckingState pageTitle="Community Settings" />;
  if (!hasAdminCapability(access, "community_settings")) {
    return (
      <div className="mx-auto max-w-xl px-4 py-6">
        <div className="soft-card p-5 sm:p-6" role="alert">
          <p className="eyebrow">Admin</p>
          <h1 className="hero-display-sm mt-1">Akses Community Settings diperlukan</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Akun ini belum memiliki izin untuk mengubah konten komunitas.
          </p>
        </div>
      </div>
    );
  }
  if (isValidElement(children) && children.type === CommunityForm) {
    return cloneElement(children as ReactElement<CommunityFormProps>, {
      diagnosticsEnabled: access?.role === "superadmin" && access.status === "active",
      adminRole: access?.role ?? null,
      canCommunitySettings: hasAdminCapability(access, "community_settings"),
    });
  }
  return children;
}

export function CommunityForm({
  diagnosticsEnabled = false,
  adminRole = null,
  canCommunitySettings = false,
}: CommunityFormProps) {
  const convex = useConvex();
  const adminToken = typeof window === "undefined" ? null : getAdminToken();
  const rawSettings = useQuery(
    api.community.getAdminCommunitySettings,
    adminToken ? { adminToken } : "skip",
  ) as PartialSettingsResponse;
  const settings = useMemo(() => normalizeSettingsResponse(rawSettings), [rawSettings]);
  const slowLoading = useSlowLoading(rawSettings === undefined);

  const upsertSettings = useAdminMutation(api.community.upsertCommunitySettings);
  const generateUploadUrl = useAdminMutation(api.community.generateCommunityImageUploadUrl);
  const setHeroImage = useAdminMutation(api.community.setHeroImage);
  const clearHeroImage = useAdminMutation(api.community.clearHeroImage);
  const createChampionShowcaseSlide = useAdminMutation(api.community.createChampionShowcaseSlide);
  const updateChampionShowcaseSlide = useAdminMutation(api.community.updateChampionShowcaseSlide);
  const deleteChampionShowcaseSlide = useAdminMutation(api.community.deleteChampionShowcaseSlide);
  const reorderChampionShowcaseSlides = useAdminMutation(
    api.community.reorderChampionShowcaseSlides,
  );
  const toggleChampionShowcaseSlide = useAdminMutation(api.community.toggleChampionShowcaseSlide);

  const [diagnostic, setDiagnostic] = useState<Season3UploadDiagnostic>({
    stage: "IDLE",
    errorMessage: null,
    showcaseId: null,
    imageStorageIdExists: false,
    baselineUpdatedAt: null,
  });
  const season3CreateStarted = useRef(false);
  const [season3CreatedId, setSeason3CreatedId] = useState<string | null>(null);
  const [season3CreateError, setSeason3CreateError] = useState<string | null>(null);
  const season3Showcase =
    settings?.championShowcases.find((slide) =>
      season3CreatedId ? slide.id === season3CreatedId : isSeason3Showcase(slide),
    ) ?? null;

  useEffect(() => {
    if (!diagnosticsEnabled || !settings || season3Showcase || season3CreateStarted.current) return;
    season3CreateStarted.current = true;
    setSeason3CreateError(null);
    void createChampionShowcaseSlide({
      seasonLabel: "Season 3",
      championTeamName: "Season 3 Winner",
      isActive: false,
    })
      .then((result) => {
        if (
          !result ||
          typeof result !== "object" ||
          !("id" in result) ||
          typeof result.id !== "string"
        ) {
          setSeason3CreateError("Season 3 create flow returned no stable ID.");
          return;
        }
        setSeason3CreatedId(result.id);
      })
      .catch((error) => {
        setSeason3CreateError(
          safeDiagnosticError(
            error,
            "Season 3 showcase creation failed.",
            adminRole,
            canCommunitySettings,
          ),
        );
      });
  }, [
    adminRole,
    canCommunitySettings,
    createChampionShowcaseSlide,
    diagnosticsEnabled,
    season3Showcase,
    settings,
  ]);

  useEffect(() => {
    if (!diagnosticsEnabled || settings === undefined) return;
    const proof = readSeason3RefreshProof();
    if (!proof) return;
    const persisted = settings.championShowcases.find((slide) => slide.id === proof.showcaseId);
    if (
      !persisted ||
      persisted.updatedAt === proof.baselineUpdatedAt ||
      !persisted.hasImageStorageId ||
      !persisted.imageUrl
    ) {
      sessionStorage.removeItem(SEASON_3_REFRESH_PROOF_KEY);
      setDiagnostic({
        stage: "ADMIN_READBACK_FAILED",
        errorMessage: "Banner image tidak ditemukan pada admin readback setelah refresh.",
        showcaseId: proof.showcaseId,
        imageStorageIdExists: persisted?.hasImageStorageId === true,
        baselineUpdatedAt: proof.baselineUpdatedAt,
      });
      return;
    }
    setDiagnostic((current) =>
      current.stage === "COMPLETE"
        ? current
        : {
            stage: "ADMIN_READBACK_SUCCESS",
            errorMessage: null,
            showcaseId: persisted.id,
            imageStorageIdExists: true,
            baselineUpdatedAt: proof.baselineUpdatedAt,
          },
    );
    const timeout = window.setTimeout(() => {
      if (readSeason3RefreshProof()?.showcaseId !== proof.showcaseId) return;
      sessionStorage.removeItem(SEASON_3_REFRESH_PROOF_KEY);
      setDiagnostic((current) => ({
        ...current,
        stage: "ADMIN_READBACK_FAILED",
        errorMessage: "Banner tersimpan tetapi gambar tidak selesai dirender setelah refresh.",
      }));
    }, 10000);
    return () => window.clearTimeout(timeout);
  }, [diagnosticsEnabled, settings]);

  useEffect(() => {
    if (!diagnosticsEnabled || !season3Showcase) return;
    setDiagnostic((current) =>
      current.stage === "IDLE"
        ? {
            ...current,
            showcaseId: season3Showcase.id,
            imageStorageIdExists: season3Showcase.hasImageStorageId,
          }
        : current,
    );
  }, [diagnosticsEnabled, season3Showcase?.hasImageStorageId, season3Showcase?.id]);

  const [introText, setIntroText] = useState("");
  const [whatsapp, setWhatsapp] = useState("");
  const [sosmed, setSosmed] = useState<SosmedEntry[]>(() =>
    SOSMED_PLATFORMS.map((platform) => ({
      platform: platform.id,
      username: "",
      url: "",
    })),
  );
  const [hydrated, setHydrated] = useState(false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!settings || hydrated) return;
    setIntroText(settings.introText ?? "");
    setWhatsapp(settings.adminWhatsappNumber ?? "");
    if (settings.sosmedLinks.length > 0) {
      const byPlatform = new Map(settings.sosmedLinks.map((item) => [item.platform, item]));
      setSosmed(
        SOSMED_PLATFORMS.map((platform) => ({
          platform: platform.id,
          username: byPlatform.get(platform.id)?.username ?? "",
          url: byPlatform.get(platform.id)?.url ?? "",
        })),
      );
    }
    setHydrated(true);
  }, [hydrated, settings]);

  const handleSosmedChange = (platform: string, field: "username" | "url", value: string) => {
    setSosmed((prev) =>
      prev.map((entry) => (entry.platform === platform ? { ...entry, [field]: value } : entry)),
    );
  };

  const uploadImage = async (file: File) => {
    return uploadCommunityImage(file, () => generateUploadUrl({}));
  };

  const reportSeason3Stage = (
    stage: Season3UploadDiagnosticStage,
    errorMessage: string | null = null,
    details: Partial<Season3UploadDiagnostic> = {},
  ) => {
    if (!diagnosticsEnabled) return;
    setDiagnostic((current) => ({
      ...current,
      ...details,
      stage,
      errorMessage,
      showcaseId: details.showcaseId ?? current.showcaseId ?? season3Showcase?.id ?? null,
      imageStorageIdExists:
        details.imageStorageIdExists ??
        (stage === "STORAGE_ID_RECEIVED" ? true : current.imageStorageIdExists),
    }));
    logCommunityImageUploadStep(
      "season-3-banner",
      stage.endsWith("FAILED") ? "FAIL" : "PASS",
      stage,
      details.showcaseId ?? undefined,
    );

    if (
      stage === "ADMIN_READBACK_SUCCESS" &&
      details.showcaseId &&
      details.baselineUpdatedAt !== undefined
    ) {
      try {
        sessionStorage.setItem(
          SEASON_3_REFRESH_PROOF_KEY,
          JSON.stringify({
            showcaseId: details.showcaseId,
            baselineUpdatedAt: details.baselineUpdatedAt,
          }),
        );
        window.location.reload();
      } catch {
        setDiagnostic((current) => ({
          ...current,
          stage: "ADMIN_READBACK_FAILED",
          errorMessage: "Admin readback succeeded, but the refresh proof could not be saved.",
        }));
      }
    }
  };

  const handleSeason3BannerRendered = (slide: AdminChampionShowcaseSlide) => {
    if (!diagnosticsEnabled) return;
    const proof = readSeason3RefreshProof();
    if (!proof || proof.showcaseId !== slide.id) return;
    sessionStorage.removeItem(SEASON_3_REFRESH_PROOF_KEY);
    if (
      slide.updatedAt === proof.baselineUpdatedAt ||
      !slide.hasImageStorageId ||
      !slide.imageUrl
    ) {
      reportSeason3Stage("ADMIN_READBACK_FAILED", "Banner tidak bertahan setelah refresh.", {
        showcaseId: slide.id,
        imageStorageIdExists: slide.hasImageStorageId,
        baselineUpdatedAt: proof.baselineUpdatedAt,
      });
      return;
    }
    reportSeason3Stage("COMPLETE", null, {
      showcaseId: slide.id,
      imageStorageIdExists: true,
      baselineUpdatedAt: proof.baselineUpdatedAt,
    });
  };

  const handleSeason3BannerFailed = (slide: AdminChampionShowcaseSlide) => {
    const proof = readSeason3RefreshProof();
    if (!proof || proof.showcaseId !== slide.id) return;
    sessionStorage.removeItem(SEASON_3_REFRESH_PROOF_KEY);
    reportSeason3Stage(
      "ADMIN_READBACK_FAILED",
      "Persisted Season 3 Banner failed to render after refresh.",
      {
        showcaseId: slide.id,
        imageStorageIdExists: slide.hasImageStorageId,
        baselineUpdatedAt: proof.baselineUpdatedAt,
      },
    );
  };

  const handleSave = async () => {
    setBusy(true);
    try {
      const filteredSosmed = sosmed.filter((entry) => entry.url.trim() !== "");
      await upsertSettings({
        introText: introText.trim() || undefined,
        adminWhatsappNumber: whatsapp.trim() || undefined,
        sosmedLinks: filteredSosmed.length > 0 ? filteredSosmed : undefined,
      });
      toast.success("Base settings tersimpan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal simpan settings."));
    } finally {
      setBusy(false);
    }
  };

  const handleHeroUpload = async (file: File) => {
    setBusy(true);
    try {
      const storageId = await uploadImage(file);
      await setHeroImage({ storageId: storageId as never });
      toast.success("Hero banner ke-update.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Upload hero banner gagal."));
    } finally {
      setBusy(false);
    }
  };

  const handleCreateChampionSlide = async () => {
    try {
      await createChampionShowcaseSlide({
        seasonLabel: "Season Baru",
        championTeamName: "Tim Juara",
      });
      toast.success("Slide champion showcase ditambahkan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal tambah slide champion showcase."));
    }
  };

  const moveIds = <T extends { id: string }>(items: T[], id: string, direction: "up" | "down") => {
    const index = items.findIndex((item) => item.id === id);
    if (index < 0) return null;
    const targetIndex = direction === "up" ? index - 1 : index + 1;
    if (targetIndex < 0 || targetIndex >= items.length) return null;
    const next = [...items];
    [next[index], next[targetIndex]] = [next[targetIndex], next[index]];
    return next.map((item) => item.id);
  };

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <header>
        <p className="eyebrow">Admin Panel</p>
        <h1 className="hero-display-md mt-1">Community Settings</h1>
        <p className="mt-2 text-sm text-[var(--ink-secondary)]">
          Kelola konten homepage user: hero, intro, sosial, dan champion showcase slider.
        </p>
      </header>

      {settings === undefined && slowLoading && (
        <div className="soft-card p-5 text-sm text-[var(--ink-secondary)]">
          Community settings belum kebaca. Form tetap tampil, tapi data awal mungkin belum sinkron.
        </div>
      )}

      <section className="soft-card p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--ink)]">Hero Banner</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Banner paling atas di homepage user. Ratio 16:9, max 5MB.
        </p>
        {settings?.heroImageUrl ? (
          <div className="relative mt-3 aspect-[16/9] w-full overflow-hidden rounded-xl border border-[var(--line)]">
            <img
              src={settings.heroImageUrl}
              alt="Hero banner"
              className="h-full w-full object-cover"
            />
            <button
              type="button"
              onClick={async () => {
                if (!confirm("Hapus hero banner?")) return;
                try {
                  await clearHeroImage({});
                  toast.success("Hero banner dihapus.");
                } catch (error) {
                  toast.error(extractErrorMessage(error, "Gagal hapus hero banner."));
                }
              }}
              className="absolute top-2 right-2 inline-flex items-center gap-1 rounded-full bg-red-600/90 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              <Trash2 className="h-3.5 w-3.5" /> Hapus
            </button>
          </div>
        ) : (
          <div className="mt-3 flex aspect-[16/9] w-full items-center justify-center rounded-xl border-2 border-dashed border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-muted)]">
            <ImgIcon className="h-8 w-8" />
          </div>
        )}
        <label className="soft-button-secondary mt-3 inline-flex w-full cursor-pointer items-center justify-center gap-2">
          <Upload className="h-4 w-4" />
          <span>Upload Hero Banner</span>
          <input
            type="file"
            accept="image/*"
            className="hidden"
            disabled={busy}
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void handleHeroUpload(file);
              event.target.value = "";
            }}
          />
        </label>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <label className="block">
          <h2 className="text-base font-bold text-[var(--ink)]">Intro PLP</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Paragraf “Apa itu Pak Login Pak” di homepage user.
          </p>
          <textarea
            value={introText}
            onChange={(event) => setIntroText(event.target.value)}
            rows={5}
            maxLength={500}
            placeholder="Pak Login Pak (PLP) adalah komunitas mabar..."
            className="soft-input mt-3 w-full resize-none"
          />
          <p className="mt-1 text-right text-[10px] text-[var(--ink-muted)]">
            {introText.length}/500
          </p>
        </label>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <h2 className="text-base font-bold text-[var(--ink)]">Sosmed Links</h2>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          Username + URL per platform. Kosongin URL kalau gak mau tampil di homepage user.
        </p>
        <div className="mt-4 space-y-4">
          {SOSMED_PLATFORMS.map((platform) => {
            const entry = sosmed.find((item) => item.platform === platform.id);
            return (
              <div
                key={platform.id}
                className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3"
              >
                <p className="text-xs font-bold tracking-wider text-[var(--ink)] uppercase">
                  {platform.label}
                </p>
                <div className="mt-2 grid gap-2 sm:grid-cols-2">
                  <input
                    value={entry?.username ?? ""}
                    onChange={(event) =>
                      handleSosmedChange(platform.id, "username", event.target.value)
                    }
                    placeholder="username"
                    className="soft-input"
                  />
                  <input
                    value={entry?.url ?? ""}
                    onChange={(event) => handleSosmedChange(platform.id, "url", event.target.value)}
                    placeholder="https://..."
                    className="soft-input"
                  />
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <label className="block">
          <h2 className="text-base font-bold text-[var(--ink)]">Nomor Admin (WhatsApp)</h2>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            Format: +628xxxxxxxxxx. Tampil di tombol “Lapor Admin” di homepage user.
          </p>
          <input
            value={whatsapp}
            onChange={(event) => setWhatsapp(event.target.value)}
            placeholder="+628xxxxxxxxxx"
            inputMode="tel"
            className="soft-input mt-3 w-full"
          />
        </label>
      </section>

      <section className="soft-card p-5 sm:p-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="text-base font-bold text-[var(--ink)]">Champion Showcase Slider</h2>
            <p className="mt-1 text-xs text-[var(--ink-muted)]">
              Menggantikan card champion statis di bawah homepage. Hanya showcase aktif + punya
              image yang tampil.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void handleCreateChampionSlide()}
            className="soft-button-secondary inline-flex items-center gap-2"
          >
            <Plus className="h-4 w-4" />
            Tambah Showcase
          </button>
        </div>

        {diagnosticsEnabled && (
          <div
            className="mt-4 rounded-xl border border-amber-500/25 bg-amber-500/5 p-3 text-xs"
            aria-live="polite"
          >
            <h3 className="font-bold text-[var(--ink)]">Season 3 Banner upload diagnostic</h3>
            <p className="mt-1">Stage: {diagnostic.stage}</p>
            <p>
              Stable ID: {diagnostic.showcaseId ?? season3Showcase?.id ?? season3CreatedId ?? "—"}
            </p>
            {settings === undefined ? (
              <p className="mt-1">Waiting for authenticated Season 3 admin readback.</p>
            ) : !season3Showcase ? (
              <p className="mt-1 font-semibold" role="status">
                SEASON_3_RECORD_MISSING
              </p>
            ) : (
              <div className="mt-1 grid gap-x-4 sm:grid-cols-2">
                <p>Season: {season3Showcase.seasonLabel}</p>
                <p>Active: {season3Showcase.isActive ? "YES" : "NO"}</p>
                <p>Desktop image exists: {season3Showcase.imageUrl ? "YES" : "NO"}</p>
                <p>Mobile image exists: {season3Showcase.mobileImageUrl ? "YES" : "NO"}</p>
              </div>
            )}
            <p>imageStorageId exists: {diagnostic.imageStorageIdExists ? "YES" : "NO"}</p>
            {(diagnostic.errorMessage ?? season3CreateError) && (
              <p className="mt-2 text-red-700" role="alert">
                {diagnostic.errorMessage ?? season3CreateError}
              </p>
            )}
          </div>
        )}

        {settings && settings.championShowcases.length > 0 ? (
          <div className="mt-4 space-y-4">
            {settings.championShowcases.map((slide, index) => (
              <ChampionShowcaseSlideEditor
                key={slide.id}
                slide={slide}
                isFirst={index === 0}
                isLast={index === settings.championShowcases.length - 1}
                onSave={async (patch) => {
                  await updateChampionShowcaseSlide({ id: slide.id, ...patch });
                }}
                onDelete={async () => {
                  await deleteChampionShowcaseSlide({ id: slide.id });
                }}
                onUpload={async (file, target, baselineUpdatedAt) => {
                  const trackedBanner =
                    diagnosticsEnabled && season3Showcase?.id === slide.id && target === "desktop";
                  const storageId = trackedBanner
                    ? await uploadCommunityImage(
                        file,
                        () => generateUploadUrl({}),
                        undefined,
                        (stage, error) => {
                          reportSeason3Stage(
                            stage,
                            error
                              ? safeDiagnosticError(
                                  error,
                                  stage === "UPLOAD_URL_FAILED"
                                    ? "Upload URL request failed."
                                    : "Storage upload failed.",
                                  adminRole,
                                  canCommunitySettings,
                                )
                              : stage.endsWith("FAILED")
                                ? safeDiagnosticError(
                                    new Error(
                                      stage === "UPLOAD_URL_FAILED"
                                        ? "Upload URL was not received."
                                        : "Storage did not return a valid storage ID.",
                                    ),
                                    "Upload failed.",
                                    adminRole,
                                    canCommunitySettings,
                                  )
                                : null,
                            { showcaseId: slide.id },
                          );
                        },
                      )
                    : await uploadImage(file);
                  try {
                    if (trackedBanner) {
                      reportSeason3Stage("UPDATE_MUTATION_STARTED", null, { showcaseId: slide.id });
                    }
                    await updateChampionShowcaseSlide({
                      id: slide.id,
                      ...(target === "desktop"
                        ? { imageStorageId: storageId }
                        : { mobileImageStorageId: storageId }),
                    });
                    logCommunityImageUploadStep(
                      "update-mutation",
                      "PASS",
                      "CHAMPION_SHOWCASE_UPDATE_SUCCEEDED",
                    );
                    if (trackedBanner) {
                      reportSeason3Stage("UPDATE_MUTATION_SUCCESS", null, { showcaseId: slide.id });
                    }
                  } catch (error) {
                    if (trackedBanner) {
                      reportSeason3Stage(
                        "UPDATE_MUTATION_FAILED",
                        safeDiagnosticError(
                          error,
                          "Penyimpanan data gambar gagal.",
                          adminRole,
                          canCommunitySettings,
                        ),
                        { showcaseId: slide.id },
                      );
                    }
                    logCommunityImageUploadStep(
                      "update-mutation",
                      "FAIL",
                      "CHAMPION_SHOWCASE_UPDATE_FAILED",
                      extractErrorMessage(error, "Penyimpanan data gambar gagal."),
                    );
                    throw error;
                  }
                  if (trackedBanner) {
                    let readbackStorageIdExists: boolean | undefined;
                    try {
                      const token = getAdminToken();
                      if (!token) throw new Error("Admin session expired before readback.");
                      const readback = await convex.query(api.community.getAdminCommunitySettings, {
                        adminToken: token,
                      });
                      const persisted = readback.championShowcases.find(
                        (item) => item.id === slide.id,
                      );
                      readbackStorageIdExists = persisted?.hasImageStorageId === true;
                      if (!persisted?.hasImageStorageId || !persisted.imageUrl) {
                        throw new Error(
                          "Persistence/normalization: Season 3 imageStorageId is missing from admin readback.",
                        );
                      }
                      reportSeason3Stage("ADMIN_READBACK_SUCCESS", null, {
                        showcaseId: slide.id,
                        imageStorageIdExists: true,
                        baselineUpdatedAt,
                      });
                    } catch (error) {
                      reportSeason3Stage(
                        "ADMIN_READBACK_FAILED",
                        safeDiagnosticError(
                          error,
                          "Authenticated admin readback failed.",
                          adminRole,
                          canCommunitySettings,
                        ),
                        {
                          showcaseId: slide.id,
                          ...(readbackStorageIdExists !== undefined
                            ? { imageStorageIdExists: readbackStorageIdExists }
                            : {}),
                          baselineUpdatedAt,
                        },
                      );
                      throw error;
                    }
                  }
                  return storageId;
                }}
                onFileSelected={
                  diagnosticsEnabled && season3Showcase?.id === slide.id
                    ? (file, showcaseId, imageStorageIdExists, baselineUpdatedAt) => {
                        reportSeason3Stage("FILE_SELECTED", null, {
                          showcaseId,
                          imageStorageIdExists,
                          baselineUpdatedAt,
                        });
                        if (!file.type.startsWith("image/") || file.size > 5 * 1024 * 1024) {
                          setDiagnostic((current) => ({
                            ...current,
                            errorMessage: "File harus berupa gambar berukuran maksimal 5MB.",
                          }));
                        }
                      }
                    : undefined
                }
                onBannerImageRendered={
                  diagnosticsEnabled && season3Showcase?.id === slide.id
                    ? handleSeason3BannerRendered
                    : undefined
                }
                onBannerImageFailed={
                  diagnosticsEnabled && season3Showcase?.id === slide.id
                    ? handleSeason3BannerFailed
                    : undefined
                }
                onToggle={async (isActive) => {
                  await toggleChampionShowcaseSlide({ id: slide.id, isActive });
                }}
                onMove={async (direction) => {
                  const ids = moveIds(settings.championShowcases, slide.id, direction);
                  if (!ids) return;
                  await reorderChampionShowcaseSlides({ ids });
                }}
              />
            ))}
          </div>
        ) : (
          <EmptySliderState
            icon={<Crown className="h-5 w-5" />}
            title="Belum ada champion showcase slide."
            body="Tambah season juara dulu, lalu upload image dan aktifkan kalau sudah siap tampil."
          />
        )}
      </section>

      <div className="sticky bottom-20 sm:bottom-4">
        <button
          type="button"
          onClick={() => void handleSave()}
          disabled={busy}
          className="soft-button-primary w-full disabled:opacity-50"
        >
          {busy ? "Nyimpen..." : "Simpan Intro dan Sosmed"}
        </button>
      </div>
    </div>
  );
}

function EmptySliderState({ icon, title, body }: { icon: ReactNode; title: string; body: string }) {
  return (
    <div className="mt-4 rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] px-4 py-5 text-sm text-[var(--ink-secondary)]">
      <div className="mb-2 inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--surface)] text-[var(--ink-muted)]">
        {icon}
      </div>
      <p className="font-semibold text-[var(--ink)]">{title}</p>
      <p className="mt-1">{body}</p>
    </div>
  );
}

function SlidePreview({
  imageUrl,
  title,
  subtitle,
  badge,
  fallbackIcon,
  onImageLoad,
  onImageError,
}: {
  imageUrl: string | null;
  title: string;
  subtitle?: string | null;
  badge?: string | null;
  fallbackIcon: React.ReactNode;
  onImageLoad?: () => void;
  onImageError?: () => void;
}) {
  return (
    <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)]">
      <div className="relative aspect-[4/5] w-full">
        {imageUrl ? (
          <img
            src={imageUrl}
            alt={title}
            className="h-full w-full object-cover"
            onLoad={onImageLoad}
            onError={onImageError}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-3 bg-[var(--surface)] px-4 text-center text-[var(--ink-muted)]">
            {fallbackIcon}
            <span className="text-xs font-semibold">Image belum diisi</span>
          </div>
        )}
      </div>
      <div className="space-y-1 px-3 py-3">
        {badge && (
          <span className="inline-flex rounded-full bg-[var(--ink)]/8 px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase text-[var(--ink-secondary)]">
            {badge}
          </span>
        )}
        <p className="text-sm font-bold leading-tight text-[var(--ink)]">{title}</p>
        {subtitle && (
          <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">{subtitle}</p>
        )}
      </div>
    </div>
  );
}

function StatusPill({ active, visible }: { active: boolean; visible: boolean }) {
  const className = active
    ? visible
      ? "border-emerald-500/35 bg-emerald-500/10 text-emerald-700"
      : "border-amber-500/35 bg-amber-500/10 text-amber-700"
    : "border-slate-300 bg-slate-100 text-slate-600";

  return (
    <span
      className={
        "inline-flex items-center rounded-full border px-2.5 py-1 text-[10px] font-semibold tracking-wider uppercase " +
        className
      }
    >
      {active ? (visible ? "Live di homepage" : "Aktif tapi tertahan") : "Nonaktif"}
    </span>
  );
}

function UpcomingEventSlideEditor({
  slide,
  isFirst,
  isLast,
  onSave,
  onDelete,
  onUpload,
  onToggle,
  onMove,
}: {
  slide: AdminUpcomingEventSlide;
  isFirst: boolean;
  isLast: boolean;
  onSave: (patch: {
    title: string;
    subtitle: string | null;
    badge: string | null;
    ctaLabel: string | null;
    ctaHref: string | null;
    sortOrder: number;
    startsAt: number | null;
    endsAt: number | null;
  }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onUpload: (file: File, target: "desktop" | "mobile") => Promise<unknown>;
  onToggle: (isActive: boolean) => Promise<unknown>;
  onMove: (direction: "up" | "down") => Promise<unknown>;
}) {
  const [title, setTitle] = useState(slide.title);
  const [subtitle, setSubtitle] = useState(slide.subtitle ?? "");
  const [badge, setBadge] = useState(slide.badge ?? "");
  const [ctaLabel, setCtaLabel] = useState(slide.ctaLabel ?? "");
  const [ctaHref, setCtaHref] = useState(slide.ctaHref ?? "");
  const [sortOrder, setSortOrder] = useState(String(slide.sortOrder));
  const [startsAt, setStartsAt] = useState(formatDateTimeLocalInput(slide.startsAt));
  const [endsAt, setEndsAt] = useState(formatDateTimeLocalInput(slide.endsAt));
  const [busyAction, setBusyAction] = useState<string | null>(null);

  useEffect(() => {
    setTitle(slide.title);
    setSubtitle(slide.subtitle ?? "");
    setBadge(slide.badge ?? "");
    setCtaLabel(slide.ctaLabel ?? "");
    setCtaHref(slide.ctaHref ?? "");
    setSortOrder(String(slide.sortOrder));
    setStartsAt(formatDateTimeLocalInput(slide.startsAt));
    setEndsAt(formatDateTimeLocalInput(slide.endsAt));
  }, [slide]);

  const runAction = async (
    action: string,
    fn: () => Promise<unknown>,
    success: string,
    failure: string,
  ) => {
    setBusyAction(action);
    try {
      await fn();
      toast.success(success);
    } catch (error) {
      toast.error(extractErrorMessage(error, failure));
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <article className="soft-card-flat overflow-hidden p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          <SlidePreview
            imageUrl={slide.imageUrl}
            title={slide.title}
            subtitle={slide.subtitle}
            badge={slide.badge}
            fallbackIcon={<CalendarClock className="h-6 w-6" />}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Banner
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void runAction(
                      "desktop-upload",
                      () => onUpload(file, "desktop"),
                      "Image upcoming event diupdate.",
                      "Gagal upload image upcoming event.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Mobile
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    void runAction(
                      "mobile-upload",
                      () => onUpload(file, "mobile"),
                      "Mobile image upcoming event diupdate.",
                      "Gagal upload mobile image.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
          </div>

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill active={slide.isActive} visible={slide.willAppearOnHomepage} />
              {slide.mobileImageUrl && (
                <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--ink-secondary)]">
                  Mobile image siap
                </span>
              )}
            </div>
            {slide.warning && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{slide.warning}</span>
              </div>
            )}
            <p className="mt-3 font-semibold text-[var(--ink)]">CTA</p>
            <div className="mt-1 flex items-start gap-2 text-[var(--ink-secondary)]">
              <LinkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-all">{slide.ctaHref ?? "Tidak ada CTA"}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void runAction(
                  "toggle",
                  () => onToggle(!slide.isActive),
                  slide.isActive ? "Slide dinonaktifkan." : "Slide diaktifkan.",
                  "Gagal ubah status slide.",
                )
              }
              className={
                "inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold " +
                (slide.isActive
                  ? "bg-emerald-500/12 text-emerald-700 ring-1 ring-emerald-500/20"
                  : "bg-[var(--surface-frame)] text-[var(--ink-secondary)] ring-1 ring-[var(--line)]")
              }
            >
              {slide.isActive ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {slide.isActive ? "Aktif" : "Nonaktif"}
            </button>

            <button
              type="button"
              disabled={isFirst || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-up",
                  () => onMove("up"),
                  "Urutan slide diupdate.",
                  "Gagal ubah urutan slide.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Naik
            </button>
            <button
              type="button"
              disabled={isLast || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-down",
                  () => onMove("down"),
                  "Urutan slide diupdate.",
                  "Gagal ubah urutan slide.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Turun
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                if (!confirm("Hapus slide upcoming event ini?")) return;
                void runAction(
                  "delete",
                  () => onDelete(),
                  "Slide upcoming event dihapus.",
                  "Gagal hapus slide.",
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-red-600/10 px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-600/15 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Title</p>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Badge</p>
              <input
                value={badge}
                onChange={(event) => setBadge(event.target.value)}
                placeholder="Finals, Season 3, dst"
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <label className="block">
            <p className="text-xs font-semibold text-[var(--ink-muted)]">Subtitle</p>
            <textarea
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              rows={3}
              className="soft-input mt-1.5 w-full resize-none"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Label</p>
              <input
                value={ctaLabel}
                onChange={(event) => setCtaLabel(event.target.value)}
                placeholder="Lihat detail"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Href</p>
              <input
                value={ctaHref}
                onChange={(event) => setCtaHref(event.target.value)}
                placeholder="/jadwal atau https://..."
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Sort Order</p>
              <input
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                inputMode="numeric"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Starts At</p>
              <input
                type="datetime-local"
                value={startsAt}
                onChange={(event) => setStartsAt(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Ends At</p>
              <input
                type="datetime-local"
                value={endsAt}
                onChange={(event) => setEndsAt(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() =>
              void runAction(
                "save",
                () =>
                  onSave({
                    title,
                    subtitle: subtitle.trim() || null,
                    badge: badge.trim() || null,
                    ctaLabel: ctaLabel.trim() || null,
                    ctaHref: ctaHref.trim() || null,
                    sortOrder: Number.parseInt(sortOrder, 10) || 0,
                    startsAt: parseDateTimeLocalInput(startsAt),
                    endsAt: parseDateTimeLocalInput(endsAt),
                  }),
                "Slide upcoming event disimpan.",
                "Gagal simpan slide upcoming event.",
              )
            }
            className="soft-button-primary w-full disabled:opacity-50 sm:w-auto"
          >
            {busyAction === "save" ? "Nyimpen..." : "Simpan Slide"}
          </button>
        </div>
      </div>
    </article>
  );
}

export function ChampionShowcaseSlideEditor({
  slide,
  isFirst,
  isLast,
  onSave,
  onDelete,
  onUpload,
  onToggle,
  onMove,
  onFileSelected,
  onBannerImageRendered,
  onBannerImageFailed,
}: {
  slide: AdminChampionShowcaseSlide;
  isFirst: boolean;
  isLast: boolean;
  onSave: (patch: {
    seasonLabel: string;
    championTeamName: string;
    title: string | null;
    subtitle: string | null;
    ctaLabel: string | null;
    ctaHref: string | null;
    sortOrder: number;
    imageStorageId?: string;
    mobileImageStorageId?: string;
  }) => Promise<unknown>;
  onDelete: () => Promise<unknown>;
  onUpload: (
    file: File,
    target: "desktop" | "mobile",
    baselineUpdatedAt: number,
  ) => Promise<string>;
  onToggle: (isActive: boolean) => Promise<unknown>;
  onMove: (direction: "up" | "down") => Promise<unknown>;
  onFileSelected?: (
    file: File,
    showcaseId: string,
    imageStorageIdExists: boolean,
    baselineUpdatedAt: number,
  ) => void;
  onBannerImageRendered?: (slide: AdminChampionShowcaseSlide) => void;
  onBannerImageFailed?: (slide: AdminChampionShowcaseSlide) => void;
}) {
  const [seasonLabel, setSeasonLabel] = useState(slide.seasonLabel);
  const [championTeamName, setChampionTeamName] = useState(slide.championTeamName);
  const [title, setTitle] = useState(slide.title);
  const [subtitle, setSubtitle] = useState(slide.subtitle ?? "");
  const [ctaLabel, setCtaLabel] = useState(slide.ctaLabel ?? "");
  const [ctaHref, setCtaHref] = useState(slide.ctaHref ?? "");
  const [sortOrder, setSortOrder] = useState(String(slide.sortOrder));
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [pendingImageStorageId, setPendingImageStorageId] = useState<string | null>(null);
  const [pendingMobileImageStorageId, setPendingMobileImageStorageId] = useState<string | null>(
    null,
  );
  const readbackBaseline = useRef(slide.updatedAt);
  const [readbackTarget, setReadbackTarget] = useState<"desktop" | "mobile" | null>(null);

  useEffect(() => {
    setSeasonLabel(slide.seasonLabel);
    setChampionTeamName(slide.championTeamName);
    setTitle(slide.title);
    setSubtitle(slide.subtitle ?? "");
    setCtaLabel(slide.ctaLabel ?? "");
    setCtaHref(slide.ctaHref ?? "");
    setSortOrder(String(slide.sortOrder));
  }, [slide]);

  useEffect(() => {
    if (!readbackTarget || slide.updatedAt === readbackBaseline.current) return;
    const imageUrl = readbackTarget === "desktop" ? slide.imageUrl : slide.mobileImageUrl;
    if (readbackTarget === "desktop" && (!slide.hasImageStorageId || !imageUrl)) {
      logCommunityImageUploadStep(
        "readback",
        "FAIL",
        "CHAMPION_IMAGE_READBACK_MISSING",
        "Admin readback tidak menemukan imageStorageId.",
      );
      setReadbackTarget(null);
      return;
    }
    if (!imageUrl) return;
    logCommunityImageUploadStep("readback", "PASS", "CHAMPION_IMAGE_READBACK_CONFIRMED");
    setReadbackTarget(null);
  }, [
    readbackTarget,
    slide.hasImageStorageId,
    slide.id,
    slide.imageUrl,
    slide.mobileImageUrl,
    slide.updatedAt,
  ]);

  useEffect(() => {
    if (!readbackTarget) return;
    const timeout = window.setTimeout(() => {
      logCommunityImageUploadStep(
        "readback",
        "FAIL",
        "CHAMPION_IMAGE_READBACK_TIMEOUT",
        "Gambar belum terbaca kembali dari Community Settings.",
      );
      setReadbackTarget(null);
    }, 10000);
    return () => window.clearTimeout(timeout);
  }, [readbackTarget]);

  const runAction = async (
    action: string,
    fn: () => Promise<unknown>,
    success: string,
    failure: string,
  ): Promise<boolean> => {
    setBusyAction(action);
    setActionError(null);
    try {
      await fn();
      toast.success(success);
      return true;
    } catch (error) {
      const message = extractErrorMessage(error, failure);
      setActionError(message);
      toast.error(message);
      return false;
    } finally {
      setBusyAction(null);
    }
  };

  return (
    <article className="soft-card-flat overflow-hidden p-4 sm:p-5">
      <div className="grid gap-4 md:grid-cols-[220px_minmax(0,1fr)]">
        <div className="space-y-3">
          <SlidePreview
            imageUrl={slide.imageUrl}
            title={slide.championTeamName}
            subtitle={slide.subtitle ?? slide.title}
            badge={slide.seasonLabel}
            fallbackIcon={<Crown className="h-6 w-6" />}
            onImageLoad={onBannerImageRendered ? () => onBannerImageRendered(slide) : undefined}
            onImageError={onBannerImageFailed ? () => onBannerImageFailed(slide) : undefined}
          />
          <div className="grid grid-cols-2 gap-2">
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Banner
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    onFileSelected?.(file, slide.id, slide.hasImageStorageId, slide.updatedAt);
                    logCommunityImageUploadStep("file-input", "PASS", "IMAGE_FILE_SELECTED");
                    readbackBaseline.current = slide.updatedAt;
                    setReadbackTarget("desktop");
                    void runAction(
                      "desktop-upload",
                      async () => {
                        const storageId = await onUpload(file, "desktop", readbackBaseline.current);
                        setPendingImageStorageId(storageId);
                      },
                      "Image champion showcase diupdate.",
                      "Gagal upload image champion showcase.",
                    ).then((ok) => {
                      if (!ok) {
                        setReadbackTarget(null);
                      }
                    });
                  } else {
                    logCommunityImageUploadStep(
                      "file-input",
                      "FAIL",
                      "IMAGE_FILE_NOT_SELECTED",
                      "Tidak ada file gambar yang dipilih.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
            <label className="soft-button-secondary inline-flex cursor-pointer items-center justify-center gap-2 text-xs">
              <Upload className="h-4 w-4" />
              Mobile
              <input
                type="file"
                accept="image/*"
                className="hidden"
                disabled={busyAction !== null}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  if (file) {
                    logCommunityImageUploadStep("file-input", "PASS", "IMAGE_FILE_SELECTED");
                    readbackBaseline.current = slide.updatedAt;
                    setReadbackTarget("mobile");
                    void runAction(
                      "mobile-upload",
                      async () => {
                        const storageId = await onUpload(file, "mobile", readbackBaseline.current);
                        setPendingMobileImageStorageId(storageId);
                      },
                      "Mobile image champion showcase diupdate.",
                      "Gagal upload mobile image champion showcase.",
                    ).then((ok) => {
                      if (!ok) {
                        setReadbackTarget(null);
                      }
                    });
                  } else {
                    logCommunityImageUploadStep(
                      "file-input",
                      "FAIL",
                      "IMAGE_FILE_NOT_SELECTED",
                      "Tidak ada file gambar yang dipilih.",
                    );
                  }
                  event.target.value = "";
                }}
              />
            </label>
          </div>
          {actionError && (
            <p
              className="rounded-xl border border-red-500/20 bg-red-500/10 px-3 py-2 text-xs text-red-700"
              role="alert"
            >
              {actionError}
            </p>
          )}

          <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <StatusPill active={slide.isActive} visible={slide.willAppearOnHomepage} />
              {slide.mobileImageUrl && (
                <span className="rounded-full bg-[var(--surface)] px-2.5 py-1 font-semibold text-[var(--ink-secondary)]">
                  Mobile image siap
                </span>
              )}
            </div>
            {slide.warning && (
              <div className="mt-3 flex items-start gap-2 rounded-xl border border-amber-500/20 bg-amber-500/10 px-3 py-2 text-amber-800">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                <span>{slide.warning}</span>
              </div>
            )}
            <p className="mt-3 font-semibold text-[var(--ink)]">CTA</p>
            <div className="mt-1 flex items-start gap-2 text-[var(--ink-secondary)]">
              <LinkIcon className="mt-0.5 h-3.5 w-3.5 shrink-0" />
              <span className="break-all">{slide.ctaHref ?? "Tidak ada CTA"}</span>
            </div>
          </div>
        </div>

        <div className="space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() =>
                void runAction(
                  "toggle",
                  () => onToggle(!slide.isActive),
                  slide.isActive ? "Showcase dinonaktifkan." : "Showcase diaktifkan.",
                  "Gagal ubah status showcase.",
                )
              }
              className={
                "inline-flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold " +
                (slide.isActive
                  ? "bg-emerald-500/12 text-emerald-700 ring-1 ring-emerald-500/20"
                  : "bg-[var(--surface-frame)] text-[var(--ink-secondary)] ring-1 ring-[var(--line)]")
              }
            >
              {slide.isActive ? (
                <Eye className="h-3.5 w-3.5" />
              ) : (
                <EyeOff className="h-3.5 w-3.5" />
              )}
              {slide.isActive ? "Aktif" : "Nonaktif"}
            </button>

            <button
              type="button"
              disabled={isFirst || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-up",
                  () => onMove("up"),
                  "Urutan showcase diupdate.",
                  "Gagal ubah urutan showcase.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowUp className="h-3.5 w-3.5" />
              Naik
            </button>
            <button
              type="button"
              disabled={isLast || busyAction !== null}
              onClick={() =>
                void runAction(
                  "move-down",
                  () => onMove("down"),
                  "Urutan showcase diupdate.",
                  "Gagal ubah urutan showcase.",
                )
              }
              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs disabled:opacity-50"
            >
              <ArrowDown className="h-3.5 w-3.5" />
              Turun
            </button>
            <button
              type="button"
              disabled={busyAction !== null}
              onClick={() => {
                if (!confirm("Hapus champion showcase ini?")) return;
                void runAction(
                  "delete",
                  () => onDelete(),
                  "Champion showcase dihapus.",
                  "Gagal hapus showcase.",
                );
              }}
              className="inline-flex items-center gap-1.5 rounded-full bg-red-600/10 px-3 py-2 text-xs font-semibold text-red-700 ring-1 ring-red-600/15 disabled:opacity-50"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Hapus
            </button>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Season Label</p>
              <input
                value={seasonLabel}
                onChange={(event) => setSeasonLabel(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Champion Team</p>
              <input
                value={championTeamName}
                onChange={(event) => setChampionTeamName(event.target.value)}
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Title</p>
              <input
                value={title}
                onChange={(event) => setTitle(event.target.value)}
                placeholder="Kosongin kalau mau auto dari nama tim"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">Sort Order</p>
              <input
                value={sortOrder}
                onChange={(event) => setSortOrder(event.target.value)}
                inputMode="numeric"
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <label className="block">
            <p className="text-xs font-semibold text-[var(--ink-muted)]">Subtitle</p>
            <textarea
              value={subtitle}
              onChange={(event) => setSubtitle(event.target.value)}
              rows={3}
              className="soft-input mt-1.5 w-full resize-none"
            />
          </label>

          <div className="grid gap-3 sm:grid-cols-2">
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Label</p>
              <input
                value={ctaLabel}
                onChange={(event) => setCtaLabel(event.target.value)}
                placeholder="Lihat roster"
                className="soft-input mt-1.5 w-full"
              />
            </label>
            <label className="block">
              <p className="text-xs font-semibold text-[var(--ink-muted)]">CTA Href</p>
              <input
                value={ctaHref}
                onChange={(event) => setCtaHref(event.target.value)}
                placeholder="/season/1 atau https://..."
                className="soft-input mt-1.5 w-full"
              />
            </label>
          </div>

          <button
            type="button"
            disabled={busyAction !== null}
            onClick={() => {
              const imagePatch = {
                ...(pendingImageStorageId ? { imageStorageId: pendingImageStorageId } : {}),
                ...(pendingMobileImageStorageId
                  ? { mobileImageStorageId: pendingMobileImageStorageId }
                  : {}),
              };
              logCommunityImageUploadStep(
                "save-payload",
                "PASS",
                Object.keys(imagePatch).length > 0
                  ? "IMAGE_STORAGE_ID_INCLUDED"
                  : "IMAGE_STORAGE_ID_NOT_CHANGED",
              );
              void runAction(
                "save",
                () =>
                  onSave({
                    seasonLabel,
                    championTeamName,
                    title: title.trim() || null,
                    subtitle: subtitle.trim() || null,
                    ctaLabel: ctaLabel.trim() || null,
                    ctaHref: ctaHref.trim() || null,
                    sortOrder: Number.parseInt(sortOrder, 10) || 0,
                    ...imagePatch,
                  }),
                "Champion showcase disimpan.",
                "Gagal simpan champion showcase.",
              );
            }}
            className="soft-button-primary w-full disabled:opacity-50 sm:w-auto"
          >
            {busyAction === "save" ? "Nyimpen..." : "Simpan Showcase"}
          </button>
        </div>
      </div>
    </article>
  );
}

function formatDateTimeLocalInput(value: number | null | undefined): string {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const offset = date.getTimezoneOffset() * 60_000;
  return new Date(date.getTime() - offset).toISOString().slice(0, 16);
}

function parseDateTimeLocalInput(value: string): number | null {
  if (!value.trim()) return null;
  const parsed = new Date(value);
  return Number.isNaN(parsed.getTime()) ? null : parsed.getTime();
}
