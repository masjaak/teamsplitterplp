import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ChevronRight, ImageIcon, MoveUp, MoveDown, Settings2 } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { type ProductSummary } from "./types";

// ---------------------------------------------------------------------------
// Homepage Showcase Section
// ---------------------------------------------------------------------------

export function HomepageShowcaseSection({
  products,
  adminToken,
  onEdit,
}: {
  products: ProductSummary[] | undefined;
  adminToken: string;
  onEdit: (id: Id<"merchProducts">) => void;
}) {
  const [expanded, setExpanded] = useState(true);
  const [toast, setToast] = useState<string | null>(null);
  const [previewSlide, setPreviewSlide] = useState(0);

  const setShowOnLanding = useMutation(api.merch.setShowOnLanding);
  const setLandingSortOrder = useMutation(api.merch.setLandingSortOrder);
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const eligibleProducts = (products ?? []).filter((p) => !p.archivedAt);

  const selectedLandingProducts = eligibleProducts
    .filter((p) => p.showOnLanding)
    .sort((a, b) => {
      if (a.isFeatured && !b.isFeatured) return -1;
      if (!a.isFeatured && b.isFeatured) return 1;
      const aOrder = a.landingSortOrder ?? 999;
      const bOrder = b.landingSortOrder ?? 999;
      return aOrder - bOrder;
    });

  const canSelectLanding = (p: ProductSummary) => {
    if (!p.isVisible) return { ok: false, reason: "Produk disembunyikan" };
    if (p.archivedAt) return { ok: false, reason: "Produk diarsipkan" };
    if (!p.hasCover) return { ok: false, reason: "Cover belum tersedia" };
    return { ok: true, reason: "" };
  };

  const featuredProduct = eligibleProducts.find((p) => p.isFeatured);

  const handleToggleLanding = async (id: Id<"merchProducts">, current: boolean) => {
    const key = `toggle-${id}`;
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      await setShowOnLanding({ adminToken, id, showOnLanding: !current });
      showToast(!current ? "Ditambahkan ke homepage" : "Dihapus dari homepage");
    } catch (err) {
      showToast(extractErrorMessage(err, "Gagal mengubah"));
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  };

  const handleMoveOrder = async (id: Id<"merchProducts">, direction: "up" | "down") => {
    const key = `move-${id}`;
    setBusy((prev) => ({ ...prev, [key]: true }));
    try {
      const sorted = selectedLandingProducts;
      const currentIndex = sorted.findIndex((p) => p._id === id);
      const targetIndex = direction === "up" ? currentIndex - 1 : currentIndex + 1;
      if (targetIndex < 0 || targetIndex >= sorted.length) return;

      const target = sorted[targetIndex];
      const currentLandingOrder = sorted[currentIndex].landingSortOrder ?? currentIndex + 1;
      const targetLandingOrder = target.landingSortOrder ?? targetIndex + 1;

      await setLandingSortOrder({ adminToken, id, landingSortOrder: targetLandingOrder });
      await setLandingSortOrder({ adminToken, id: target._id, landingSortOrder: currentLandingOrder });
      showToast("Urutan diubah");
    } catch (err) {
      showToast(extractErrorMessage(err, "Gagal mengubah urutan"));
    } finally {
      setBusy((prev) => ({ ...prev, [key]: false }));
    }
  };

  const hasMultiple = selectedLandingProducts.length > 1;

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
      {toast && (
        <div className="fixed right-4 top-16 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-3">
          <Settings2 className="h-4 w-4 text-[var(--ink-muted)]" />
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">
              Homepage Showcase
              {selectedLandingProducts.length > 0 && (
                <span className="ml-2 rounded-full bg-[var(--action)] px-2 py-0.5 text-[11px] text-white">
                  {selectedLandingProducts.length}
                </span>
              )}
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              Pilih produk yang ingin ditampilkan di halaman utama.
            </p>
          </div>
        </div>
        <ChevronRight
          className={`h-4 w-4 text-[var(--ink-muted)] transition-transform ${expanded ? "rotate-90" : ""}`}
        />
      </button>

      {/* Content */}
      {expanded && (
        <div className="border-t border-[var(--line)] p-4 space-y-4">
          {/* Featured info */}
          {featuredProduct && (
            <div className="rounded-xl border border-[var(--landing-blue)]/20 bg-[var(--landing-blue)]/5 p-3">
              <p className="text-xs text-[var(--ink-secondary)]">
                <strong className="text-[var(--ink)]">{featuredProduct.name}</strong> adalah produk featured.
                Produk featured otomatis tampil sebagai slide pertama.
              </p>
            </div>
          )}

          {selectedLandingProducts.length <= 1 && (
            <p className="text-xs text-[var(--ink-muted)]">
              Produk akan tampil sebagai featured section tanpa slider.
            </p>
          )}
          {hasMultiple && (
            <p className="text-xs text-[var(--ink-muted)]">
              Produk akan berpindah otomatis setiap 6 detik.
            </p>
          )}

          {/* Product Selection */}
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Semua Produk ({eligibleProducts.length} tersedia, {selectedLandingProducts.length} dipilih)
            </p>
            <div className="space-y-2">
              {eligibleProducts.map((p) => {
                const eligibility = canSelectLanding(p);
                const isSelected = p.showOnLanding;
                const isFeaturedProduct = p.isFeatured;
                return (
                  <div
                    key={String(p._id)}
                    className={`flex items-center gap-3 rounded-lg border px-3 py-2 ${
                      isSelected
                        ? "border-[var(--action)]/30 bg-[var(--action)]/5"
                        : "border-[var(--line)] bg-white"
                    }`}
                  >
                    <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-frame)]">
                      {p.coverUrl ? (
                        <img src={p.coverUrl} alt="" className="h-full w-full object-cover" />
                      ) : (
                        <div className="flex h-full items-center justify-center">
                          <ImageIcon className="h-4 w-4 text-[var(--ink-muted)]" />
                        </div>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-[var(--ink)] truncate">
                        {p.name}
                        {isFeaturedProduct && (
                          <span className="ml-2 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                            Featured
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {p.category}
                        {!eligibility.ok && ` · ${eligibility.reason}`}
                      </p>
                    </div>
                    <div className="flex items-center gap-1">
                      {isSelected && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleMoveOrder(p._id, "up")}
                            disabled={busy[`move-${p._id}`] || selectedLandingProducts.indexOf(p) === 0}
                            className="rounded-lg border border-[var(--line)] p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] disabled:opacity-30"
                            aria-label="Naik"
                          >
                            <MoveUp className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => handleMoveOrder(p._id, "down")}
                            disabled={busy[`move-${p._id}`] || selectedLandingProducts.indexOf(p) === selectedLandingProducts.length - 1}
                            className="rounded-lg border border-[var(--line)] p-1 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] disabled:opacity-30"
                            aria-label="Turun"
                          >
                            <MoveDown className="h-3 w-3" />
                          </button>
                        </>
                      )}
                      <button
                        type="button"
                        onClick={() => onEdit(p._id)}
                        className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
                      >
                        Edit
                      </button>
                      {!isFeaturedProduct && (
                        <label className="flex items-center gap-1.5 rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={isSelected}
                            onChange={() => handleToggleLanding(p._id, isSelected)}
                            disabled={!eligibility.ok || busy[`toggle-${p._id}`]}
                            className="h-3.5 w-3.5 rounded border-[var(--line-strong)]"
                          />
                          Homepage
                        </label>
                      )}
                    </div>
                  </div>
                );
              })}
              {eligibleProducts.length === 0 && (
                <p className="text-sm text-[var(--ink-muted)]">Belum ada produk yang tersedia.</p>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
