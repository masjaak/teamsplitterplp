import { useEffect, useMemo, useRef, useState } from "react";
import { useConvex, useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { toast } from "sonner";
import { Crown, Image as ImgIcon, Plus, Trash2, Upload } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { logCommunityImageUploadStep, uploadCommunityImage } from "@/lib/community-image-upload";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { ChampionShowcaseSlideEditor } from "./components/ChampionShowcaseSlideEditor";
import { CommunitySettingsFields } from "./components/CommunitySettingsFields";
import { EmptySliderState } from "./components/SlidePreview";
import { UpcomingEventSlideEditor } from "./components/UpcomingEventSlideEditor";
import {
  isSeason3Showcase,
  normalizeSettingsResponse,
  readSeason3RefreshProof,
  safeDiagnosticError,
  SEASON_3_REFRESH_PROOF_KEY,
  SOSMED_PLATFORMS,
  type AdminChampionShowcaseSlide,
  type CommunityFormProps,
  type Season3UploadDiagnostic,
  type Season3UploadDiagnosticStage,
  type SosmedEntry,
  type PartialSettingsResponse,
} from "./model";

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

      <CommunitySettingsFields
        introText={introText}
        onIntroTextChange={setIntroText}
        sosmed={sosmed}
        onSosmedChange={handleSosmedChange}
        whatsapp={whatsapp}
        onWhatsappChange={setWhatsapp}
      />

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
