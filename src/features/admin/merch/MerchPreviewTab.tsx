import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Loader2 } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";

// ---------------------------------------------------------------------------
// Preview Tab
// ---------------------------------------------------------------------------

export function PreviewTab({ productId }: { productId: Id<"merchProducts"> }) {
  const adminToken = getAdminToken() ?? "";
  const preview = useQuery(api.merch.getAdminPreview, { adminToken, id: productId });
  const [viewMode, setViewMode] = useState<"desktop" | "mobile">("desktop");

  if (!preview) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
      </div>
    );
  }

  return (
    <div>
      <div className="mb-4 flex gap-2">
        <button
          type="button"
          onClick={() => setViewMode("desktop")}
          className={
            "rounded-xl px-3 py-1.5 text-xs font-bold " +
            (viewMode === "desktop" ? "bg-[var(--ink)] text-[var(--surface)]" : "border border-[var(--line)] text-[var(--ink-secondary)]")
          }
        >
          Desktop
        </button>
        <button
          type="button"
          onClick={() => setViewMode("mobile")}
          className={
            "rounded-xl px-3 py-1.5 text-xs font-bold " +
            (viewMode === "mobile" ? "bg-[var(--ink)] text-[var(--surface)]" : "border border-[var(--line)] text-[var(--ink-secondary)]")
          }
        >
          Mobile
        </button>
      </div>

      <div
        className={
          "overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface-body)] " +
          (viewMode === "mobile" ? "mx-auto max-w-[375px]" : "w-full")
        }
      >
        {/* Card Preview */}
        <div className="p-4">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Card Preview</p>
          <div className="mx-auto max-w-[320px] rounded-2xl border border-[var(--line)] bg-white shadow-sm">
            <div className="aspect-[4/5] overflow-hidden rounded-t-2xl bg-[var(--surface-frame)]">
              {preview.coverUrl ? (
                <img src={preview.coverUrl} alt="" className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full flex-col items-center justify-center gap-2 bg-[var(--surface-frame)] p-4 text-center">
                  <p className="text-sm font-bold text-[var(--ink)]">{preview.name}</p>
                  <p className="text-[11px] text-[var(--ink-muted)]">Desain dalam pengembangan</p>
                </div>
              )}
            </div>
            <div className="p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--ink-muted)]">{preview.categoryLabel}</p>
              <p className="mt-1 text-sm font-bold text-[var(--ink)]">{preview.name}</p>
              <p className="mt-1 text-xs text-[var(--ink-secondary)] line-clamp-2">{preview.shortDescription}</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{preview.priceLabel ?? "Harga akan diumumkan"}</p>
            </div>
          </div>
        </div>

        {/* Detail Preview */}
        <div className="border-t border-[var(--line)] p-4">
          <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Detail Preview</p>
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              {preview.coverUrl ? (
                <img src={preview.coverUrl} alt="" className="w-full rounded-2xl border border-[var(--line)]" />
              ) : (
                <div className="flex aspect-[4/5] items-center justify-center rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)]">
                  <p className="text-sm text-[var(--ink-muted)]">No cover image</p>
                </div>
              )}
            </div>
            <div className="space-y-3">
              <p className="text-[11px] font-semibold uppercase tracking-[0.15em] text-[var(--ink-muted)]">{preview.categoryLabel}</p>
              <h3 className="text-xl font-black text-[var(--ink)]">{preview.name}</h3>
              <p className="text-sm text-[var(--ink-secondary)]">{preview.shortDescription}</p>
              <p className="text-sm font-bold text-[var(--ink)]">{preview.priceLabel ?? "Harga akan diumumkan"}</p>
              <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-3">
                <p className="text-xs text-[var(--ink-muted)]">Status Produksi</p>
                <p className="text-sm font-bold text-[var(--ink)]">{preview.status}</p>
              </div>
              <button
                type="button"
                disabled
                className="w-full rounded-full bg-[var(--ink-muted)]/20 px-4 py-2.5 text-sm font-bold text-[var(--ink-muted)]"
              >
                Pemesanan Belum Dibuka
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
