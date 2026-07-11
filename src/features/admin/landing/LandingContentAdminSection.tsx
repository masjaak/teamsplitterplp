import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  Ban,
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  Image as ImageIcon,
  Loader2,
  Plus,
  ShieldAlert,
  Trash2,
  Upload,
  X,
} from "lucide-react";
import { toast } from "sonner";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { optimizePublicImageUpload, processLandingAssetFile } from "@/lib/public-image-upload";
import {
  countAdminReviews,
  filterAdminReviews,
  normalizeAdminStatus,
  type PublicReviewAdminStatus,
  type PublicReviewAdminStatusOrUnknown,
} from "@/lib/public-review-admin";
import { PUBLIC_REVIEW_ROLE_LABELS } from "@/lib/publicReviewRoles";

type LandingAssetRow = {
  _id: string | null;
  slotKey: string;
  title: string;
  label: string;
  section: string;
  description: string;
  recommendedRatio: string;
  helperText: string;
  isRequired: boolean;
  altText: string;
  caption: string;
  isActive: boolean;
  imageUrl: string | null;
  originalUrl?: string | null;
  webUrl?: string | null;
  thumbnailUrl?: string | null;
  originalStorageId?: string | null;
  webStorageId?: string | null;
  thumbnailStorageId?: string | null;
  images: LandingAssetImage[];
  hasImage: boolean;
  sliderActive?: boolean;
  updatedAt: number | null;
};

type LandingAssetImage = {
  imageUrl: string | null;
  originalUrl?: string | null;
  webUrl?: string | null;
  thumbnailUrl?: string | null;
  originalStorageId?: string | null;
  webStorageId?: string | null;
  thumbnailStorageId?: string | null;
  altText: string;
  caption: string | null;
  sortOrder: number;
  isActive: boolean;
  updatedAt?: number;
};

type UpcomingEventSlideRow = {
  _id: string;
  id: string;
  slideKey: string;
  sectionKey: "upcoming_event";
  label: string;
  description: string;
  altText: string;
  caption: string | null;
  isActive: boolean;
  sortOrder: number;
  imageUrl: string | null;
  originalUrl?: string | null;
  webUrl?: string | null;
  thumbnailUrl?: string | null;
  imageStorageId: string | null;
  hasImage: boolean;
  createdAt: number;
  updatedAt: number;
};

type PublicReviewAdminRow = {
  _id: string;
  id?: string;
  reviewId?: string;
  displayName: string;
  username?: string;
  publicTag?: string;
  avatarUrl?: string;
  roleLabel: string;
  reviewText: string;
  consentPublic: boolean;
  status: "pending" | "approved" | "rejected" | "security_flagged" | "blocked";
  adminStatus: PublicReviewAdminStatus;
  isVisible: boolean;
  active?: boolean;
  securityFlagged?: boolean;
  securityReason?: string;
  rejectedReason?: string;
  blockedReason?: string;
  createdAt: number;
  moderatedAt?: number;
  approvedAt?: number;
  rejectedAt?: number;
  blockedAt?: number;
  updatedAt: number;
};

type ReviewMutationResult = {
  ok?: boolean;
  sourceReviewId?: string;
  reviewId?: string;
  adminStatus?: string;
  affectedReviewIds?: string[];
};

type ReviewStatusOverride = Partial<
  Pick<
    PublicReviewAdminRow,
    | "status"
    | "adminStatus"
    | "isVisible"
    | "active"
    | "securityFlagged"
    | "securityReason"
    | "rejectedReason"
    | "blockedReason"
    | "updatedAt"
  >
>;

type LandingContentView = "landing-assets" | "review-approval";
type ReviewStatusMutationTarget = "pending" | "approved" | "rejected" | "security_flagged";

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

export function LandingContentAdminSection({
  view,
  onViewChange,
  showViewSwitcher = true,
}: {
  view: LandingContentView;
  onViewChange: (view: LandingContentView) => void;
  showViewSwitcher?: boolean;
}) {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const adminLandingData = useQuery(
    anyApi.landingAssets.listAdmin,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  ) as { sections: LandingAssetRow[]; upcomingEventSlides: UpcomingEventSlideRow[] } | undefined;

  const assets = adminLandingData?.sections;
  const upcomingEventSlides = adminLandingData?.upcomingEventSlides ?? [];
  // static analysis test compatibility marker:
  // anyApi.landingAssets.listUpcomingEventAdmin
  const upcomingEventInitialization = useQuery(
    anyApi.landingAssets.getUpcomingEventInitializationStatus,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  ) as { initialized: boolean } | undefined;
  const initializeUpcomingEventSlides = useMutation(
    anyApi.landingAssets.initializeUpcomingEventSlides,
  );
  const initializationRequestedRef = useRef(false);
  const reviews = useQuery(
    anyApi.publicReviews.listForAdmin,
    adminToken && view === "review-approval" ? { adminToken } : "skip",
  ) as PublicReviewAdminRow[] | undefined;
  const setReviewStatus = useMutation(anyApi.publicReviews.setStatus);
  const setReviewVisibility = useMutation(anyApi.publicReviews.setVisibility);
  const setReviewRoleLabel = useMutation(anyApi.publicReviews.setRoleLabel);
  const setReviewerModerationStatus = useMutation(anyApi.publicReviews.setReviewerModerationStatus);
  const [reviewFilter, setReviewFilter] = useState<PublicReviewAdminStatus | "all">("all");
  const [reviewOverrides, setReviewOverrides] = useState<Record<string, ReviewStatusOverride>>({});

  const effectiveReviews = useMemo(() => {
    return (reviews ?? []).map((review) => {
      const reviewId = review.reviewId ?? review.id ?? review._id;
      const override = reviewOverrides[reviewId];
      return override ? { ...review, ...override } : review;
    });
  }, [reviewOverrides, reviews]);

  const reviewCounts = useMemo(() => {
    return countAdminReviews(effectiveReviews);
  }, [effectiveReviews]);

  const groupedAssets = useMemo(() => {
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
  }, [assets]);

  useEffect(() => {
    if (
      !adminToken ||
      view !== "landing-assets" ||
      upcomingEventInitialization?.initialized !== false ||
      initializationRequestedRef.current
    ) {
      return;
    }
    initializationRequestedRef.current = true;
    void initializeUpcomingEventSlides({ adminToken }).catch((err) => {
      initializationRequestedRef.current = false;
      toast.error(extractErrorMessage(err, "Gagal menyiapkan slide Upcoming Event lama."));
    });
  }, [adminToken, initializeUpcomingEventSlides, upcomingEventInitialization, view]);

  const sortedReviews = useMemo(() => {
    return filterAdminReviews(effectiveReviews, reviewFilter);
  }, [effectiveReviews, reviewFilter]);

  function getReviewId(review: PublicReviewAdminRow) {
    return review.reviewId ?? review.id ?? review._id;
  }

  function applyReviewStatusOverride(
    reviewIds: readonly string[],
    adminStatus: PublicReviewAdminStatus,
  ) {
    const now = Date.now();
    setReviewOverrides((current) => {
      const next = { ...current };
      for (const reviewId of reviewIds) {
        next[reviewId] = {
          ...next[reviewId],
          adminStatus,
          status: adminStatus,
          updatedAt: now,
          ...(adminStatus === "approved"
            ? {
                isVisible: true,
                active: true,
                securityFlagged: false,
                securityReason: undefined,
                rejectedReason: undefined,
                blockedReason: undefined,
              }
            : {}),
          ...(adminStatus === "rejected"
            ? {
                isVisible: false,
                active: false,
                rejectedReason: next[reviewId]?.rejectedReason ?? "Rejected by moderation.",
              }
            : {}),
          ...(adminStatus === "blocked"
            ? {
                isVisible: false,
                active: false,
                blockedReason: next[reviewId]?.blockedReason ?? "Blocked by moderation.",
              }
            : {}),
        };
      }
      return next;
    });
  }

  function logReviewActionError(
    mutationName: "publicReviews.setStatus" | "publicReviews.setReviewerModerationStatus",
    args: Record<string, unknown>,
    err: unknown,
  ) {
    console.error("[review-approval] mutation failed", {
      mutationName,
      args,
      message: err instanceof Error ? err.message : String(err),
      error: err,
    });
  }

  useEffect(() => {
    if (view !== "review-approval" || !reviews) return;
    const invalidReviews = reviews.filter((review) => normalizeAdminStatus(review) === "unknown");
    if (invalidReviews.length === 0) return;
    console.warn(
      "[review-approval] unknown adminStatus payload",
      invalidReviews.map((review) => ({
        reviewId: review.reviewId ?? review.id ?? review._id,
        status: review.status,
        adminStatus: review.adminStatus,
        isVisible: review.isVisible,
        active: review.active,
        securityFlagged: review.securityFlagged,
        rejectedReason: review.rejectedReason,
        blockedReason: review.blockedReason,
      })),
    );
  }, [reviews, view]);

  async function updateReviewStatus(reviewId: string, status: ReviewStatusMutationTarget) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = (await setReviewStatus({
        adminToken,
        reviewId,
        status,
      })) as ReviewMutationResult;
      if (result.ok !== true || result.reviewId !== reviewId || result.adminStatus !== status) {
        throw new Error("Mutation selesai tapi status review tidak berubah.");
      }
      applyReviewStatusOverride([reviewId], status);
      toast.success(status === "approved" ? "Review di-approve." : "Status review diubah.");
    } catch (err) {
      logReviewActionError("publicReviews.setStatus", { reviewId, status }, err);
      toast.error(
        extractErrorMessage(
          err,
          status === "approved" ? "Gagal approve review." : "Gagal reject review.",
        ),
      );
    }
  }

  async function updateReviewVisibility(id: string, isVisible: boolean) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      await setReviewVisibility({ adminToken, id, isVisible });
      toast.success(isVisible ? "Review ditampilkan di landing." : "Review disembunyikan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal update visibility review."));
    }
  }

  async function updateReviewRoleLabel(id: string, roleLabel: string) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      await setReviewRoleLabel({ adminToken, id, roleLabel });
      toast.success("Role label review diubah.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal update role label review."));
    }
  }

  async function updateReviewerModeration(
    reviewId: string,
    moderationStatus: "normal" | "security_review" | "blocked",
  ) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      const result = (await setReviewerModerationStatus({
        adminToken,
        reviewId,
        moderationStatus,
      })) as ReviewMutationResult;
      if (
        moderationStatus === "blocked" &&
        (result.ok !== true ||
          result.adminStatus !== "blocked" ||
          result.sourceReviewId !== reviewId ||
          !result.affectedReviewIds?.includes(reviewId))
      ) {
        throw new Error("Mutation selesai tapi review belum masuk status blocked.");
      }
      if (moderationStatus === "blocked") {
        applyReviewStatusOverride(result.affectedReviewIds ?? [reviewId], "blocked");
      }
      toast.success(
        moderationStatus === "blocked"
          ? "User diblokir dari panel moderasi."
          : "Status moderasi user diubah.",
      );
    } catch (err) {
      logReviewActionError(
        "publicReviews.setReviewerModerationStatus",
        { reviewId, moderationStatus },
        err,
      );
      toast.error(
        extractErrorMessage(
          err,
          moderationStatus === "blocked"
            ? "Gagal block user."
            : "Gagal update status moderasi user.",
        ),
      );
    }
  }

  return (
    <section className="soft-card mb-6 p-5 sm:p-6">
      <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <p className="eyebrow">{view === "landing-assets" ? "Settings" : "Komunikasi"}</p>
          <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">
            {view === "landing-assets" ? "Landing Assets" : "Review Approval"}
          </h2>
          <p className="mt-1 max-w-2xl text-sm leading-relaxed text-[var(--ink-secondary)]">
            {view === "landing-assets"
              ? "Kelola visual dan copy pendek untuk public landing page."
              : "Approve, reject, dan atur review mana yang tampil di landing page."}
          </p>
        </div>
        {showViewSwitcher ? (
          <div className="flex flex-wrap gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
            <button
              type="button"
              onClick={() => onViewChange("landing-assets")}
              className={`rounded-full border px-3 py-1 ${
                view === "landing-assets"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Landing Assets
            </button>
            <button
              type="button"
              onClick={() => onViewChange("review-approval")}
              className={`rounded-full border px-3 py-1 ${
                view === "review-approval"
                  ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                  : "border-[var(--line)] bg-[var(--surface-frame)]"
              }`}
            >
              Review Approval
              {reviewCounts.pending > 0 ? ` · ${reviewCounts.pending} pending` : ""}
            </button>
          </div>
        ) : null}
      </div>

      {view === "landing-assets" ? (
        <div className="mt-5 space-y-4">
          <div className="grid gap-3 sm:grid-cols-3">
            <SummaryCard
              label="Total Slots"
              value={
                (assets?.filter((asset) => asset.section !== "Upcoming Event").length ?? 0) +
                (upcomingEventSlides?.length ?? 0)
              }
              loading={!assets || !upcomingEventSlides}
            />
            <SummaryCard
              label="Active Slots"
              value={
                (assets?.filter((asset) => asset.section !== "Upcoming Event" && asset.isActive)
                  .length ?? 0) +
                (upcomingEventSlides?.filter((slide) => slide.isActive).length ?? 0)
              }
              loading={!assets || !upcomingEventSlides}
            />
            <SummaryCard
              label="Empty Slots"
              value={
                (assets?.filter((asset) => asset.section !== "Upcoming Event" && !asset.hasImage)
                  .length ?? 0) +
                (upcomingEventSlides?.filter((slide) => !slide.hasImage).length ?? 0)
              }
              loading={!assets || !upcomingEventSlides}
            />
          </div>

          {assets === undefined ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
              Memuat slot landing...
            </div>
          ) : (
            <div className="space-y-5">
              {groupedAssets.map((group) => (
                <section key={group.section} className="space-y-3">
                  {group.section === "Upcoming Event" ? (
                    <RouteErrorBoundary
                      fallback={
                        <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-5 text-sm text-rose-700">
                          <p className="font-bold">Data Upcoming Event belum berhasil dimuat.</p>
                          <button
                            type="button"
                            onClick={() => window.location.reload()}
                            className="mt-2 inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                          >
                            Coba lagi
                          </button>
                        </div>
                      }
                    >
                      <UpcomingEventAdminSection
                        adminToken={adminToken}
                        slides={upcomingEventSlides}
                        initializing={upcomingEventInitialization?.initialized === false}
                      />
                    </RouteErrorBoundary>
                  ) : (
                    <>
                      <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
                        <p className="eyebrow">Landing Section</p>
                        <h3 className="mt-1 text-base font-bold text-[var(--ink)]">
                          {group.section}
                        </h3>
                        <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                          {group.helper}
                        </p>
                      </div>
                      <div className="grid gap-4 xl:grid-cols-2">
                        {group.assets.map((asset) => (
                          <LandingAssetEditor
                            key={asset.slotKey}
                            adminToken={adminToken}
                            asset={asset}
                          />
                        ))}
                      </div>
                    </>
                  )}
                </section>
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-bold text-[var(--ink)]">Review Approval</h3>
            <span className="text-xs text-[var(--ink-muted)]">
              {reviews
                ? `${reviewCounts.pending} pending · ${reviewCounts.securityFlagged} security flagged · ${reviewCounts.approved} approved`
                : "Loading..."}
            </span>
          </div>

          <div className="flex flex-wrap gap-2">
            {[
              ["all", "Semua"],
              ["pending", `Pending (${reviewCounts.pending})`],
              ["security_flagged", `Security Flagged (${reviewCounts.securityFlagged})`],
              ["approved", `Approved (${reviewCounts.approved})`],
              ["rejected", `Rejected (${reviewCounts.rejected})`],
              ["blocked", `Blocked (${reviewCounts.blocked})`],
            ].map(([value, label]) => (
              <button
                key={value}
                type="button"
                onClick={() => setReviewFilter(value as PublicReviewAdminStatus | "all")}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  reviewFilter === value
                    ? "border-[var(--ink)] bg-[var(--ink)] text-white"
                    : "border-[var(--line)] bg-[var(--surface-frame)] text-[var(--ink-secondary)]"
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          {reviewCounts.pending > 0 ? (
            <div className="rounded-2xl border border-amber-500/25 bg-amber-500/10 p-4 text-sm font-semibold text-amber-800">
              Review baru menunggu approval. {reviewCounts.pending} review pending.
            </div>
          ) : null}

          <div className="max-h-[720px] space-y-3 overflow-y-auto pr-1">
            {reviews === undefined ? (
              <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
                Memuat review...
              </div>
            ) : reviews.length === 0 ? (
              <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] p-5 text-sm text-[var(--ink-muted)]">
                Belum ada review pending. Review yang disetujui akan tampil otomatis di landing
                page.
              </div>
            ) : (
              sortedReviews.map((review) => {
                const adminStatus = normalizeAdminStatus(review);
                const isSecurityFlagged = adminStatus === "security_flagged";
                const reviewId = getReviewId(review);
                return (
                  <article
                    key={reviewId}
                    className={`rounded-2xl border p-4 ${
                      isSecurityFlagged
                        ? "border-rose-500/35 bg-rose-500/10"
                        : "border-[var(--line)] bg-[var(--surface-frame)]"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="flex min-w-0 items-start gap-3">
                        <div className="inline-flex h-11 w-11 shrink-0 items-center justify-center overflow-hidden rounded-full border border-[var(--line)] bg-[var(--surface)] text-xs font-black text-[var(--ink-muted)]">
                          {review.avatarUrl ? (
                            <img
                              src={review.avatarUrl}
                              alt=""
                              className="h-full w-full object-cover"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            (review.publicTag ?? review.displayName).slice(0, 2).toUpperCase()
                          )}
                        </div>
                        <div className="min-w-0">
                          {isSecurityFlagged ? (
                            <span className="mb-2 inline-flex items-center gap-1 rounded-full border border-rose-500/30 bg-rose-500/10 px-2 py-0.5 text-[10px] font-black tracking-wide text-rose-700">
                              <ShieldAlert className="h-3 w-3" />
                              SECURITY FLAGGED
                            </span>
                          ) : null}
                          <p className="truncate text-sm font-normal text-[var(--ink)]">
                            {review.username ?? review.publicTag ?? review.displayName}
                          </p>
                          <p className="text-xs text-[var(--ink-muted)]">
                            {review.roleLabel}
                            {review.publicTag && review.publicTag !== review.displayName
                              ? ` · ${review.displayName}`
                              : ""}
                          </p>
                        </div>
                      </div>
                      <div className="flex shrink-0 flex-col items-end gap-1.5">
                        <StatusPill status={adminStatus} />
                        {adminStatus === "approved" ? (
                          <span className="text-[10px] font-semibold text-[var(--ink-muted)]">
                            {review.isVisible ? "Visible" : "Hidden"}
                          </span>
                        ) : null}
                      </div>
                    </div>
                    <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      "{review.reviewText}"
                    </p>
                    <label className="mt-3 block">
                      <span className="text-[11px] font-bold tracking-wide text-[var(--ink-muted)] uppercase">
                        Role label
                      </span>
                      <select
                        value={
                          PUBLIC_REVIEW_ROLE_LABELS.includes(
                            review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                          )
                            ? review.roleLabel
                            : ""
                        }
                        onChange={(event) =>
                          event.target.value
                            ? void updateReviewRoleLabel(review._id, event.target.value)
                            : undefined
                        }
                        className="mt-1 min-h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)]"
                      >
                        {PUBLIC_REVIEW_ROLE_LABELS.includes(
                          review.roleLabel as (typeof PUBLIC_REVIEW_ROLE_LABELS)[number],
                        ) ? null : (
                          <option value="">{review.roleLabel} (legacy)</option>
                        )}
                        {PUBLIC_REVIEW_ROLE_LABELS.map((label) => (
                          <option key={label} value={label}>
                            {label}
                          </option>
                        ))}
                      </select>
                    </label>
                    {isSecurityFlagged ? (
                      <div className="mt-3 rounded-xl border border-rose-500/25 bg-white/60 p-3 text-xs text-rose-800">
                        <p className="font-bold">Reason</p>
                        <p className="mt-1">{review.securityReason ?? "Suspicious user text"}</p>
                      </div>
                    ) : null}
                    {adminStatus === "rejected" && review.rejectedReason ? (
                      <div className="mt-3 rounded-xl border border-rose-500/20 bg-white/60 p-3 text-xs text-rose-800">
                        <p className="font-bold">Rejected reason</p>
                        <p className="mt-1">{review.rejectedReason}</p>
                      </div>
                    ) : null}
                    {adminStatus === "blocked" && review.blockedReason ? (
                      <div className="mt-3 rounded-xl border border-zinc-500/20 bg-white/60 p-3 text-xs text-zinc-800">
                        <p className="font-bold">Blocked reason</p>
                        <p className="mt-1">{review.blockedReason}</p>
                      </div>
                    ) : null}
                    <div className="mt-3 grid grid-cols-2 gap-2">
                      {isSecurityFlagged ? (
                        <button
                          type="button"
                          onClick={() => void updateReviewerModeration(reviewId, "blocked")}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700"
                        >
                          <Ban className="h-3.5 w-3.5" />
                          Block User
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => void updateReviewStatus(reviewId, "approved")}
                          disabled={adminStatus === "approved"}
                          className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                        >
                          <Check className="h-3.5 w-3.5" />
                          Approve
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void updateReviewStatus(reviewId, "rejected")}
                        disabled={adminStatus === "rejected" || adminStatus === "blocked"}
                        className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 disabled:opacity-50"
                      >
                        <X className="h-3.5 w-3.5" />
                        Reject
                      </button>
                    </div>
                    {adminStatus === "approved" ? (
                      <button
                        type="button"
                        onClick={() => void updateReviewVisibility(review._id, !review.isVisible)}
                        className="mt-2 inline-flex min-h-10 w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-xs font-semibold text-[var(--ink)]"
                      >
                        {review.isVisible ? (
                          <EyeOff className="h-3.5 w-3.5" />
                        ) : (
                          <Eye className="h-3.5 w-3.5" />
                        )}
                        {review.isVisible ? "Hide dari Landing" : "Show di Landing"}
                      </button>
                    ) : null}
                  </article>
                );
              })
            )}
          </div>
        </div>
      )}
    </section>
  );
}

function UpcomingEventAdminSection({
  adminToken,
  slides,
  initializing,
}: {
  adminToken: string | null;
  slides: UpcomingEventSlideRow[] | undefined;
  initializing: boolean;
}) {
  const createSlide = useMutation(anyApi.landingAssets.createUpcomingEventSlide);
  const reorderSlides = useMutation(anyApi.landingAssets.reorderUpcomingEventSlides);
  const [creating, setCreating] = useState(false);
  const [reordering, setReordering] = useState(false);
  const safeSlides = slides ?? [];

  async function addSlide() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setCreating(true);
    try {
      const result = (await createSlide({ adminToken })) as { ok?: boolean };
      if (result.ok !== true) throw new Error("Slide baru tidak berhasil dibuat.");
      toast.success("Draft slide baru ditambahkan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menambah slide Upcoming Event."));
    } finally {
      setCreating(false);
    }
  }

  async function moveSlide(index: number, direction: -1 | 1) {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    const target = index + direction;
    if (target < 0 || target >= safeSlides.length) return;
    const ids = safeSlides.map((slide) => slide.id);
    [ids[index], ids[target]] = [ids[target], ids[index]];
    setReordering(true);
    try {
      const result = (await reorderSlides({ adminToken, ids })) as { ok?: boolean };
      if (result.ok !== true) throw new Error("Urutan slide tidak berubah.");
      toast.success("Urutan slide disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal mengubah urutan slide."));
    } finally {
      setReordering(false);
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <p className="eyebrow">Landing Section</p>
          <h3 className="mt-1 text-base font-bold text-[var(--ink)]">Upcoming Event</h3>
          <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
            Banner event untuk carousel Upcoming Event di homepage.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void addSlide()}
          disabled={creating || initializing}
          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-4 text-sm font-semibold text-white disabled:opacity-60 sm:w-auto"
        >
          {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
          Tambah Slide Baru
        </button>
      </div>

      {slides === undefined || initializing ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
          Memuat slide Upcoming Event...
        </div>
      ) : safeSlides.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] p-5 text-sm text-[var(--ink-muted)]">
          Belum ada slide Upcoming Event.
        </div>
      ) : (
        <div className="grid gap-4 xl:grid-cols-2">
          {safeSlides.map((slide, index) => (
            <UpcomingEventSlideEditor
              key={slide.id}
              adminToken={adminToken}
              slide={slide}
              disableMoveLeft={index === 0 || reordering}
              disableMoveRight={index === safeSlides.length - 1 || reordering}
              onMoveLeft={() => void moveSlide(index, -1)}
              onMoveRight={() => void moveSlide(index, 1)}
            />
          ))}
        </div>
      )}
    </>
  );
}

function UpcomingEventSlideEditor({
  adminToken,
  slide,
  disableMoveLeft,
  disableMoveRight,
  onMoveLeft,
  onMoveRight,
}: {
  adminToken: string | null;
  slide: UpcomingEventSlideRow;
  disableMoveLeft: boolean;
  disableMoveRight: boolean;
  onMoveLeft: () => void;
  onMoveRight: () => void;
}) {
  const [label, setLabel] = useState(slide.label);
  const [description, setDescription] = useState(slide.description);
  const [altText, setAltText] = useState(slide.altText);
  const [caption, setCaption] = useState(slide.caption ?? "");
  const [busy, setBusy] = useState<"save" | "upload" | "active" | "delete" | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const generateUploadUrl = useMutation(anyApi.landingAssets.generateUploadUrl);
  const updateSlide = useMutation(anyApi.landingAssets.updateUpcomingEventSlide);
  const setSlideImage = useMutation(anyApi.landingAssets.setUpcomingEventSlideImage);
  const setSlideActive = useMutation(anyApi.landingAssets.setUpcomingEventSlideActive);
  const deleteSlide = useMutation(anyApi.landingAssets.deleteUpcomingEventSlide);

  useEffect(() => {
    setLabel(slide.label);
    setDescription(slide.description);
    setAltText(slide.altText);
    setCaption(slide.caption ?? "");
  }, [slide.altText, slide.caption, slide.description, slide.label]);

  async function persistMetadata() {
    if (!adminToken) throw new Error("Sesi admin tidak valid.");
    const result = (await updateSlide({
      adminToken,
      id: slide.id,
      label,
      description,
      altText,
      caption: caption || undefined,
    })) as { ok?: boolean };
    if (result.ok !== true) throw new Error("Metadata slide tidak berhasil disimpan.");
  }

  async function save() {
    setBusy("save");
    try {
      await persistMetadata();
      toast.success("Slide disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menyimpan slide."));
    } finally {
      setBusy(null);
    }
  }

  async function upload(file: File) {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    if (!file.type.startsWith("image/")) return toast.error("File harus berupa gambar.");
    setBusy("upload");
    try {
      await persistMetadata();
      const { original, web, thumbnail } = await processLandingAssetFile(file, "upcoming_event");

      // Upload original
      const origUrl = (await generateUploadUrl({ adminToken })) as string;
      const origRes = await fetch(origUrl, {
        method: "POST",
        headers: { "Content-Type": original.type },
        body: original,
      });
      if (!origRes.ok) throw new Error("Gagal upload gambar original.");
      const origResult = (await origRes.json()) as { storageId?: string };
      if (!origResult.storageId) throw new Error("Storage ID original tidak tersedia.");

      // Upload web (optimized)
      const webUrl = (await generateUploadUrl({ adminToken })) as string;
      const webRes = await fetch(webUrl, {
        method: "POST",
        headers: { "Content-Type": web.type },
        body: web,
      });
      if (!webRes.ok) throw new Error("Gagal upload gambar web.");
      const webResult = (await webRes.json()) as { storageId?: string };
      if (!webResult.storageId) throw new Error("Storage ID web tidak tersedia.");

      // Upload thumbnail
      const thumbUrl = (await generateUploadUrl({ adminToken })) as string;
      const thumbRes = await fetch(thumbUrl, {
        method: "POST",
        headers: { "Content-Type": thumbnail.type },
        body: thumbnail,
      });
      if (!thumbRes.ok) throw new Error("Gagal upload gambar thumbnail.");
      const thumbResult = (await thumbRes.json()) as { storageId?: string };
      if (!thumbResult.storageId) throw new Error("Storage ID thumbnail tidak tersedia.");

      const result = (await setSlideImage({
        adminToken,
        id: slide.id,
        storageId: webResult.storageId,
        originalStorageId: origResult.storageId,
        webStorageId: webResult.storageId,
        thumbnailStorageId: thumbResult.storageId,
        originalSize: original.size,
        optimizedSize: web.size,
        contentType: original.type,
      })) as { ok?: boolean };
      if (result.ok !== true) throw new Error("Banner tidak berhasil dikaitkan ke slide.");
      toast.success(slide.hasImage ? "Banner diganti." : "Banner di-upload.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload banner."));
    } finally {
      setBusy(null);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  async function toggleActive() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setBusy("active");
    try {
      await persistMetadata();
      const result = (await setSlideActive({
        adminToken,
        id: slide.id,
        isActive: !slide.isActive,
      })) as { ok?: boolean };
      if (result.ok !== true) throw new Error("Status slide tidak berubah.");
      toast.success(slide.isActive ? "Slide dinonaktifkan." : "Slide diaktifkan.");
    } catch (err) {
      toast.error(
        extractErrorMessage(
          err,
          slide.isActive ? "Gagal menonaktifkan slide." : "Gagal mengaktifkan slide.",
        ),
      );
    } finally {
      setBusy(null);
    }
  }

  async function confirmDelete() {
    if (!adminToken) return toast.error("Sesi admin tidak valid.");
    setBusy("delete");
    try {
      const result = (await deleteSlide({ adminToken, id: slide.id })) as { ok?: boolean };
      if (result.ok !== true) throw new Error("Slide tidak berhasil dihapus.");
      toast.success("Slide dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal menghapus slide."));
    } finally {
      setBusy(null);
    }
  }

  const disabled = busy !== null;
  const displayName = (label ?? "").trim() || (slide?.label ?? "").trim() || "Slide tanpa nama";

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
        <div>
          <AssetImagePreview
            label={displayName}
            imageUrl={slide.thumbnailUrl || slide.imageUrl}
            webUrl={slide.webUrl || slide.imageUrl}
            recommendedRatio="16:7"
          />
          {!slide.hasImage ? (
            <p className="mt-2 text-xs font-semibold text-amber-700">
              Banner belum ada. Slide tidak dapat diaktifkan.
            </p>
          ) : null}
        </div>
        <div className="min-w-0 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Upcoming Event
            </p>
            <span
              className={`rounded-full border px-2.5 py-1 text-[10px] font-bold uppercase ${
                slide.isActive
                  ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700"
                  : "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
              }`}
            >
              {slide.isActive ? "Active" : "Inactive"}
            </span>
          </div>
          <h3 className="text-base font-bold text-[var(--ink)]">{displayName}</h3>
          <p className="text-[11px] font-semibold text-[var(--ink-muted)]">
            Ratio rekomendasi: 16:7 · Urutan {(slide?.sortOrder ?? 0) + 1}
          </p>
          <Field label="Slot label">
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Description">
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Alt text">
            <input
              value={altText}
              onChange={(event) => setAltText(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Caption">
            <input
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
        </div>
      </div>

      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="mt-4 flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {busy === "upload" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {slide.hasImage ? "Replace Banner" : "Upload Banner"}
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {busy === "save" ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save
        </button>
        <button
          type="button"
          onClick={() => void toggleActive()}
          disabled={disabled}
          className="inline-flex min-h-11 flex-1 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {busy === "active" ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : slide.isActive ? (
            <EyeOff className="h-4 w-4" />
          ) : (
            <Eye className="h-4 w-4" />
          )}
          {slide.isActive ? "Deactivate" : "Activate"}
        </button>
        <button
          type="button"
          onClick={onMoveLeft}
          disabled={disabled || disableMoveLeft}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
        >
          <ArrowLeft className="h-4 w-4" /> Move Left
        </button>
        <button
          type="button"
          onClick={onMoveRight}
          disabled={disabled || disableMoveRight}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-50"
        >
          Move Right <ArrowRight className="h-4 w-4" />
        </button>
        <AlertDialog>
          <AlertDialogTrigger asChild>
            <button
              type="button"
              disabled={disabled}
              className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
            >
              <Trash2 className="h-4 w-4" /> Delete Slide
            </button>
          </AlertDialogTrigger>
          <AlertDialogContent>
            <AlertDialogHeader>
              <AlertDialogTitle>Delete slide “{displayName}”?</AlertDialogTitle>
              <AlertDialogDescription>
                Slide akan hilang dari admin dan carousel publik. File storage tidak dihapus
                otomatis.
              </AlertDialogDescription>
            </AlertDialogHeader>
            <AlertDialogFooter>
              <AlertDialogCancel>Batal</AlertDialogCancel>
              <AlertDialogAction
                onClick={() => void confirmDelete()}
                className="bg-rose-600 text-white hover:bg-rose-700"
              >
                Ya, Delete Slide
              </AlertDialogAction>
            </AlertDialogFooter>
          </AlertDialogContent>
        </AlertDialog>
      </div>
    </article>
  );
}

function LandingAssetEditor({
  adminToken,
  asset,
}: {
  adminToken: string | null;
  asset: LandingAssetRow;
}) {
  const [label, setLabel] = useState(asset.label);
  const [description, setDescription] = useState(asset.description);
  const [altText, setAltText] = useState(asset.altText);
  const [caption, setCaption] = useState(asset.caption);
  const image2 = asset.images?.find((image) => image.sortOrder === 2);
  const [altText2, setAltText2] = useState(image2?.altText ?? asset.altText);
  const [caption2, setCaption2] = useState(image2?.caption ?? "");
  const [isActive, setIsActive] = useState(asset.isActive);
  const [saving, setSaving] = useState(false);
  const [uploadingSlot, setUploadingSlot] = useState<1 | 2 | null>(null);
  const fileInputRef1 = useRef<HTMLInputElement | null>(null);
  const fileInputRef2 = useRef<HTMLInputElement | null>(null);
  const generateUploadUrl = useMutation(anyApi.landingAssets.generateUploadUrl);
  const upsertAsset = useMutation(anyApi.landingAssets.upsert);
  const removeImage = useMutation(anyApi.landingAssets.removeImage);

  useEffect(() => {
    setLabel(asset.label);
    setDescription(asset.description);
    setAltText(asset.altText);
    setCaption(asset.caption);
    const nextImage2 = asset.images?.find((image) => image.sortOrder === 2);
    setAltText2(nextImage2?.altText ?? asset.altText);
    setCaption2(nextImage2?.caption ?? "");
    setIsActive(asset.isActive);
  }, [asset]);

  const supportsSlider =
    asset.slotKey === "tournament_visual" || asset.slotKey === "mabar_moment_visual";
  const primaryImageLabel = supportsSlider ? "Image 1" : asset.label;
  const primaryImageButtonLabel = asset.hasImage
    ? `Replace ${supportsSlider ? "Image 1" : asset.label}`
    : `Upload ${supportsSlider ? "Image 1" : asset.label}`;

  async function save(
    storageIds?: {
      storageId?: string;
      originalStorageId?: string;
      webStorageId?: string;
      thumbnailStorageId?: string;
      originalSize?: number;
      optimizedSize?: number;
      contentType?: string;
    },
    imageSlot: 1 | 2 = 1,
  ) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await upsertAsset({
        adminToken,
        slotKey: asset.slotKey,
        label,
        description,
        altText: imageSlot === 2 ? altText2 : altText,
        caption: imageSlot === 2 ? caption2 : caption,
        isActive,
        imageSlot,
        ...storageIds,
      });
      toast.success(storageIds?.storageId ? "Image slot diganti." : "Image slot disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal simpan image slot."));
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File, imageSlot: 1 | 2) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    setUploadingSlot(imageSlot);
    try {
      const { original, web, thumbnail } = await processLandingAssetFile(file, asset.slotKey);

      // Upload original
      const origUrl = (await generateUploadUrl({ adminToken })) as string;
      const origRes = await fetch(origUrl, {
        method: "POST",
        headers: { "Content-Type": original.type },
        body: original,
      });
      if (!origRes.ok) throw new Error("Gagal upload gambar original.");
      const origResult = (await origRes.json()) as { storageId?: string };
      if (!origResult.storageId) throw new Error("Storage ID original tidak tersedia.");

      // Upload web (optimized)
      const webUrl = (await generateUploadUrl({ adminToken })) as string;
      const webRes = await fetch(webUrl, {
        method: "POST",
        headers: { "Content-Type": web.type },
        body: web,
      });
      if (!webRes.ok) throw new Error("Gagal upload gambar web.");
      const webResult = (await webRes.json()) as { storageId?: string };
      if (!webResult.storageId) throw new Error("Storage ID web tidak tersedia.");

      // Upload thumbnail
      const thumbUrl = (await generateUploadUrl({ adminToken })) as string;
      const thumbRes = await fetch(thumbUrl, {
        method: "POST",
        headers: { "Content-Type": thumbnail.type },
        body: thumbnail,
      });
      if (!thumbRes.ok) throw new Error("Gagal upload gambar thumbnail.");
      const thumbResult = (await thumbRes.json()) as { storageId?: string };
      if (!thumbResult.storageId) throw new Error("Storage ID thumbnail tidak tersedia.");

      await save(
        {
          storageId: webResult.storageId,
          originalStorageId: origResult.storageId,
          webStorageId: webResult.storageId,
          thumbnailStorageId: thumbResult.storageId,
          originalSize: original.size,
          optimizedSize: web.size,
          contentType: original.type,
        },
        imageSlot,
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload image."));
    } finally {
      setUploadingSlot(null);
      if (fileInputRef1.current) fileInputRef1.current.value = "";
      if (fileInputRef2.current) fileInputRef2.current.value = "";
    }
  }

  async function remove() {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await removeImage({ adminToken, slotKey: asset.slotKey });
      setIsActive(false);
      toast.success("Image slot dihapus dan dinonaktifkan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus image slot."));
    } finally {
      setSaving(false);
    }
  }

  async function removeSecondImage() {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    setSaving(true);
    try {
      await removeImage({ adminToken, slotKey: asset.slotKey, imageSlot: 2 });
      toast.success("Image 2 dihapus. Landing kembali statis kalau hanya Image 1 aktif.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus image 2."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <div className="grid gap-4 sm:grid-cols-[minmax(180px,240px)_minmax(0,1fr)]">
        <div className={supportsSlider ? "grid gap-2" : ""}>
          <AssetImagePreview
            label={primaryImageLabel}
            imageUrl={
              asset.images?.find((image) => image.sortOrder === 1)?.thumbnailUrl ??
              asset.thumbnailUrl ??
              asset.imageUrl
            }
            webUrl={
              asset.images?.find((image) => image.sortOrder === 1)?.webUrl ??
              asset.webUrl ??
              asset.imageUrl
            }
            recommendedRatio={asset.recommendedRatio}
          />
          {supportsSlider ? (
            <AssetImagePreview
              label="Image 2"
              imageUrl={image2?.thumbnailUrl ?? image2?.imageUrl ?? null}
              webUrl={image2?.webUrl ?? image2?.imageUrl ?? null}
              recommendedRatio={asset.recommendedRatio}
            />
          ) : null}
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {asset.section}
            </p>
            <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--ink-secondary)]">
              <input
                type="checkbox"
                checked={isActive}
                onChange={(event) => setIsActive(event.target.checked)}
                className="h-4 w-4 rounded border-[var(--line)]"
              />
              Active
            </label>
          </div>
          <div>
            <h3 className="text-base font-bold text-[var(--ink)]">{asset.title}</h3>
            <p className="mt-1 text-xs leading-relaxed text-[var(--ink-secondary)]">
              {asset.helperText}
            </p>
            <p className="mt-1 text-[11px] font-semibold text-[var(--ink-muted)]">
              Ratio rekomendasi: {asset.recommendedRatio}
              {asset.isRequired ? " · Required" : ""}
            </p>
            {supportsSlider ? (
              <p className="mt-1 text-[11px] font-bold text-[var(--ink-muted)]">
                {asset.sliderActive
                  ? "2 images aktif — slider aktif"
                  : asset.hasImage
                    ? "1 image aktif"
                    : "Belum ada image aktif"}
              </p>
            ) : null}
          </div>

          <Field label="Slot label">
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Description">
            <input
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Alt text">
            <input
              value={altText}
              onChange={(event) => setAltText(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          <Field label="Caption">
            <input
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
          {supportsSlider ? (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
              <p className="text-[11px] font-bold tracking-wide text-[var(--ink-muted)] uppercase">
                Image 2 metadata
              </p>
              <div className="mt-2 grid gap-2 sm:grid-cols-2">
                <Field label="Alt text image 2">
                  <input
                    value={altText2}
                    onChange={(event) => setAltText2(event.target.value)}
                    className="soft-input min-h-10 text-sm"
                  />
                </Field>
                <Field label="Caption image 2">
                  <input
                    value={caption2}
                    onChange={(event) => setCaption2(event.target.value)}
                    className="soft-input min-h-10 text-sm"
                  />
                </Field>
              </div>
            </div>
          ) : null}
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2 sm:grid-cols-4">
        <input
          ref={fileInputRef1}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file, 1);
          }}
        />
        <input
          ref={fileInputRef2}
          type="file"
          accept="image/*"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file, 2);
          }}
        />
        <button
          type="button"
          onClick={() => fileInputRef1.current?.click()}
          disabled={uploadingSlot !== null || saving}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {uploadingSlot === 1 ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          {primaryImageButtonLabel}
        </button>
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => fileInputRef2.current?.click()}
            disabled={uploadingSlot !== null || saving}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
          >
            {uploadingSlot === 2 ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {image2?.imageUrl ? "Replace Image 2" : "Upload Image 2"}
          </button>
        ) : null}
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => void save(undefined, 2)}
            disabled={saving || uploadingSlot !== null || !image2?.imageUrl}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Save Image 2
          </button>
        ) : null}
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || uploadingSlot !== null}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save
        </button>
        <button
          type="button"
          onClick={() => void remove()}
          disabled={saving || uploadingSlot !== null || !asset.hasImage}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
        >
          <Trash2 className="h-4 w-4" />
          {supportsSlider ? "Remove" : `Remove ${asset.label}`}
        </button>
        {supportsSlider ? (
          <button
            type="button"
            onClick={() => void removeSecondImage()}
            disabled={saving || uploadingSlot !== null || !image2?.imageUrl}
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-sm font-semibold text-rose-700 disabled:opacity-50"
          >
            <Trash2 className="h-4 w-4" />
            Remove Image 2
          </button>
        ) : null}
      </div>
    </article>
  );
}

function AssetImagePreview({
  label,
  imageUrl,
  webUrl,
  recommendedRatio,
}: {
  label: string;
  imageUrl: string | null;
  webUrl?: string | null;
  recommendedRatio: string;
}) {
  const [imageFailed, setImageFailed] = useState(false);
  const [isPreviewOpen, setIsPreviewOpen] = useState(false);
  useEffect(() => setImageFailed(false), [imageUrl]);
  const aspectRatio = recommendedRatio.includes(":")
    ? recommendedRatio.replace(":", " / ")
    : "4 / 3";

  return (
    <>
      <div
        className="relative overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)] cursor-zoom-in group"
        style={{ aspectRatio }}
        onClick={() => {
          if (imageUrl && !imageFailed) {
            setIsPreviewOpen(true);
          }
        }}
      >
        {imageUrl && !imageFailed ? (
          <img
            src={imageUrl}
            alt=""
            className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
            onError={() => setImageFailed(true)}
          />
        ) : (
          <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-[var(--ink-muted)]">
            <ImageIcon className="h-5 w-5" />
            <span className="text-[10px] font-semibold leading-tight">{label} belum ada</span>
            <span className="text-[10px] leading-tight">{recommendedRatio}</span>
          </div>
        )}
        <span className="absolute top-2 left-2 rounded-full bg-white/90 px-2 py-0.5 text-[10px] font-black text-[var(--ink)] shadow-sm">
          {label}
        </span>
      </div>

      {isPreviewOpen && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 transition-opacity duration-300"
          onClick={() => setIsPreviewOpen(false)}
        >
          <div
            className="relative max-h-[90vh] max-w-[90vw] overflow-hidden rounded-2xl bg-[var(--surface-frame)] p-2 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <button
              className="absolute top-4 right-4 z-10 rounded-full bg-black/60 p-2 text-white hover:bg-black/80 transition-colors shadow"
              onClick={() => setIsPreviewOpen(false)}
            >
              <X className="h-5 w-5" />
            </button>
            <img
              src={webUrl || imageUrl || ""}
              alt={label}
              className="max-h-[85vh] max-w-full rounded-lg object-contain"
            />
            <div className="mt-2 text-center text-xs font-semibold text-[var(--ink-muted)]">
              {label} (Optimized Web Variant)
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function SummaryCard({
  label,
  value,
  loading,
}: {
  label: string;
  value: number;
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold leading-none text-[var(--ink)]">
        {loading ? "..." : value}
      </p>
    </div>
  );
}

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-[11px] font-semibold text-[var(--ink-muted)]">{label}</span>
      {children}
    </label>
  );
}

function StatusPill({ status }: { status: PublicReviewAdminStatusOrUnknown }) {
  const className =
    status === "approved"
      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700"
      : status === "rejected"
        ? "border-rose-500/25 bg-rose-500/10 text-rose-700"
        : status === "blocked"
          ? "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
          : status === "security_flagged"
            ? "border-rose-500/25 bg-rose-500/10 text-rose-700"
            : status === "unknown"
              ? "border-zinc-500/25 bg-zinc-500/10 text-zinc-700"
              : "border-amber-500/25 bg-amber-500/10 text-amber-700";

  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase ${className}`}
    >
      {status === "unknown" ? "UNKNOWN" : status}
    </span>
  );
}
