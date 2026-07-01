import { useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Check, Image as ImageIcon, Loader2, Upload, X } from "lucide-react";
import { toast } from "sonner";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";

type LandingAssetRow = {
  _id: string | null;
  slotKey: string;
  label: string;
  altText: string;
  caption: string;
  isActive: boolean;
  imageUrl: string | null;
  hasImage: boolean;
  updatedAt: number | null;
};

type PublicReviewAdminRow = {
  _id: string;
  displayName: string;
  publicTag?: string;
  roleLabel: string;
  reviewText: string;
  consentPublic: boolean;
  status: "pending" | "approved" | "rejected";
  createdAt: number;
  approvedAt?: number;
  updatedAt: number;
};

type LandingContentView = "landing-assets" | "review-approval";

export function LandingContentAdminSection({
  view,
  onViewChange,
}: {
  view: LandingContentView;
  onViewChange: (view: LandingContentView) => void;
}) {
  const adminToken = typeof window !== "undefined" ? getAdminToken() : null;
  const assets = useQuery(
    anyApi.landingAssets.listAdmin,
    adminToken && view === "landing-assets" ? { adminToken } : "skip",
  ) as LandingAssetRow[] | undefined;
  const reviews = useQuery(
    anyApi.publicReviews.listForAdmin,
    adminToken && view === "review-approval" ? { adminToken } : "skip",
  ) as PublicReviewAdminRow[] | undefined;
  const setReviewStatus = useMutation(anyApi.publicReviews.setStatus);

  const reviewCounts = useMemo(() => {
    const rows = reviews ?? [];
    return {
      pending: rows.filter((row) => row.status === "pending").length,
      approved: rows.filter((row) => row.status === "approved").length,
    };
  }, [reviews]);

  const sortedReviews = useMemo(() => {
    const rows = reviews ?? [];
    return [...rows].sort((a, b) => {
      const statusRank = { pending: 0, approved: 1, rejected: 2 };
      const rankDelta = statusRank[a.status] - statusRank[b.status];
      if (rankDelta !== 0) return rankDelta;
      return b.updatedAt - a.updatedAt;
    });
  }, [reviews]);

  async function updateReviewStatus(id: string, status: PublicReviewAdminRow["status"]) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    try {
      await setReviewStatus({ adminToken, id, status });
      toast.success(status === "approved" ? "Review di-approve." : "Status review diubah.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal update review."));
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
              ? "Upload gambar landing page."
              : "Moderasi review user untuk landing page."}
          </p>
        </div>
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
      </div>

      {view === "landing-assets" ? (
        <div className="mt-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <h3 className="text-base font-bold text-[var(--ink)]">Landing Assets</h3>
            <span className="text-xs text-[var(--ink-muted)]">
              {assets ? `${assets.length} slot` : "Loading..."}
            </span>
          </div>

          {assets === undefined ? (
            <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
              Memuat slot landing...
            </div>
          ) : (
            <div className="grid gap-3 xl:grid-cols-2">
              {assets.map((asset) => (
                <LandingAssetEditor key={asset.slotKey} adminToken={adminToken} asset={asset} />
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
                ? `${reviewCounts.pending} pending · ${reviewCounts.approved} approved`
                : "Loading..."}
            </span>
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
              sortedReviews.map((review) => (
                <article
                  key={review._id}
                  className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">
                        {review.publicTag ?? review.displayName}
                      </p>
                      <p className="text-xs text-[var(--ink-muted)]">
                        {review.roleLabel}
                        {review.publicTag && review.publicTag !== review.displayName
                          ? ` · ${review.displayName}`
                          : ""}
                      </p>
                    </div>
                    <StatusPill status={review.status} />
                  </div>
                  <p className="mt-3 text-sm leading-relaxed text-[var(--ink-secondary)]">
                    "{review.reviewText}"
                  </p>
                  <div className="mt-3 grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => void updateReviewStatus(review._id, "approved")}
                      disabled={review.status === "approved"}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3 text-xs font-semibold text-emerald-700 disabled:opacity-50"
                    >
                      <Check className="h-3.5 w-3.5" />
                      Approve
                    </button>
                    <button
                      type="button"
                      onClick={() => void updateReviewStatus(review._id, "rejected")}
                      disabled={review.status === "rejected"}
                      className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl border border-rose-500/25 bg-rose-500/10 px-3 text-xs font-semibold text-rose-700 disabled:opacity-50"
                    >
                      <X className="h-3.5 w-3.5" />
                      Reject
                    </button>
                  </div>
                </article>
              ))
            )}
          </div>
        </div>
      )}
    </section>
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
  const [altText, setAltText] = useState(asset.altText);
  const [caption, setCaption] = useState(asset.caption);
  const [isActive, setIsActive] = useState(asset.isActive);
  const [saving, setSaving] = useState(false);
  const [uploading, setUploading] = useState(false);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const generateUploadUrl = useMutation(anyApi.landingAssets.generateUploadUrl);
  const upsertAsset = useMutation(anyApi.landingAssets.upsert);

  useEffect(() => {
    setLabel(asset.label);
    setAltText(asset.altText);
    setCaption(asset.caption);
    setIsActive(asset.isActive);
  }, [asset]);

  async function save(storageId?: string) {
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
        altText,
        caption,
        isActive,
        ...(storageId ? { storageId } : {}),
      });
      toast.success(storageId ? "Image slot diganti." : "Image slot disimpan.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal simpan image slot."));
    } finally {
      setSaving(false);
    }
  }

  async function upload(file: File) {
    if (!adminToken) {
      toast.error("Sesi admin tidak valid.");
      return;
    }
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = (await generateUploadUrl({ adminToken })) as string;
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload gagal.");
      const result = (await response.json()) as { storageId: string };
      await save(result.storageId);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload image."));
    } finally {
      setUploading(false);
      if (fileInputRef.current) fileInputRef.current.value = "";
    }
  }

  return (
    <article className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <div className="grid gap-3 sm:grid-cols-[112px_minmax(0,1fr)]">
        <div className="relative aspect-[4/3] overflow-hidden rounded-xl border border-[var(--line)] bg-[var(--surface)]">
          {asset.imageUrl ? (
            <img src={asset.imageUrl} alt="" className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full flex-col items-center justify-center gap-1.5 px-3 text-center text-[var(--ink-muted)]">
              <ImageIcon className="h-5 w-5" />
              <span className="text-[10px] font-semibold leading-tight">Belum ada image</span>
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-2">
          <div className="flex items-center justify-between gap-2">
            <p className="text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {asset.slotKey}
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

          <Field label="Label">
            <input
              value={label}
              onChange={(event) => setLabel(event.target.value)}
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
          <Field label="Caption / note">
            <input
              value={caption}
              onChange={(event) => setCaption(event.target.value)}
              className="soft-input min-h-11 text-sm"
            />
          </Field>
        </div>
      </div>

      <div className="mt-3 grid grid-cols-2 gap-2">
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
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploading || saving}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm font-semibold text-[var(--ink)] disabled:opacity-60"
        >
          {uploading ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : (
            <Upload className="h-4 w-4" />
          )}
          Replace
        </button>
        <button
          type="button"
          onClick={() => void save()}
          disabled={saving || uploading}
          className="inline-flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-3 text-sm font-semibold text-white disabled:opacity-60"
        >
          {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
          Save
        </button>
      </div>
    </article>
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

function StatusPill({ status }: { status: PublicReviewAdminRow["status"] }) {
  const className =
    status === "approved"
      ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-700"
      : status === "rejected"
        ? "border-rose-500/25 bg-rose-500/10 text-rose-700"
        : "border-amber-500/25 bg-amber-500/10 text-amber-700";

  return (
    <span
      className={`rounded-full border px-2.5 py-1 text-[10px] font-semibold uppercase ${className}`}
    >
      {status}
    </span>
  );
}
