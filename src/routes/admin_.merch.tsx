import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { Component, useEffect, useState, type ReactNode, useRef, useCallback } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../convex/_generated/api";
import type { Id } from "../../convex/_generated/dataModel";
import {
  ChevronLeft, ChevronRight, Eye, EyeOff, Plus, Star, StarOff,
  Archive, RotateCcw, Loader2, Upload, Trash2, ImageIcon,
  GripVertical, Check, X, RefreshCw, AlertTriangle,
  MoveUp, MoveDown, Settings2, Eye as EyeIcon,
} from "lucide-react";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { buildProductPayload, type MerchDraft } from "@/lib/admin-merch-serializer";

export const Route = createFileRoute("/admin_/merch")({
  head: () => ({ meta: [{ title: "Merch Management — Admin" }] }),
  component: AdminMerchRoute,
});

// ---------------------------------------------------------------------------
// Error Boundary
// ---------------------------------------------------------------------------

class MerchBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() { return { hasError: true }; }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <p className="text-lg font-bold text-rose-700">Terjadi kesalahan</p>
          <p className="mt-2 text-sm text-rose-600">Merch Management gagal dimuat.</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" /> Coba Lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type ProductSummary = {
  _id: Id<"merchProducts">;
  slug: string;
  name: string;
  category: string;
  status: string;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  showOnLanding: boolean;
  landingSortOrder: number | null;
  archivedAt: number | null;
  hasCover: boolean;
  coverUrl: string | null;
  imageCount: number;
  updatedAt: number;
  createdAt: number;
};

type ProductDetail = {
  _id: Id<"merchProducts">;
  slug: string;
  name: string;
  category: string;
  status: string;
  shortDescription: string;
  description: string | null;
  story: string | null;
  priceAmount: number | null;
  priceLabel: string | null;
  sizeLabels: string[];
  sizeGuideText: string | null;
  materials: string | null;
  careInstructions: string | null;
  productionNote: string | null;
  isVisible: boolean;
  isFeatured: boolean;
  sortOrder: number;
  archivedAt: number | null;
  createdAt: number;
  updatedAt: number;
  images: Array<{
    _id: Id<"merchProductImages">;
    storageId: Id<"_storage">;
    url: string | null;
    role: "cover" | "gallery";
    alt: string;
    sortOrder: number;
  }>;
};

type Summary = { total: number; visible: number; comingSoon: number; noCover: number };

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------

const CATEGORY_OPTIONS = [
  { value: "apparel", label: "Apparel" },
  { value: "sticker", label: "Sticker" },
  { value: "patch", label: "Patch" },
  { value: "accessory", label: "Accessory" },
  { value: "other", label: "Other" },
];

const STATUS_OPTIONS = [
  { value: "in_development", label: "In Development" },
  { value: "coming_soon", label: "Coming Soon" },
  { value: "available", label: "Available" },
];

const STATUS_LABEL: Record<string, string> = {
  in_development: "In Development",
  coming_soon: "Coming Soon",
  available: "Available",
};

// ---------------------------------------------------------------------------
// Main Route
// ---------------------------------------------------------------------------

function AdminMerchRoute() {
  const [unlocked, setUnlocked] = useState(() => getAdminToken() !== null);
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);

  if (!unlocked) {
    return (
      <AdminLoginGate
        pageTitle="Merch Management"
        onUnlock={() => setUnlocked(true)}
      />
    );
  }

  return (
    <AdminShell currentPath="/admin/merch">
      <MerchBoundary>
        <MerchContent />
      </MerchBoundary>
    </AdminShell>
  );
}

function MerchContent() {
  const [view, setView] = useState<"list" | "editor">("list");
  const [editId, setEditId] = useState<Id<"merchProducts"> | null>(null);
  const [activeTab, setActiveTab] = useState<"detail" | "media" | "preview">("detail");

  const adminToken = getAdminToken() ?? "";
  const products = useQuery(api.merch.listAdmin, { adminToken });
  const summary = useQuery(api.merch.getCatalogSummary, { adminToken });
  const settings = useQuery(api.merch.getAdminSettings, { adminToken });
  const activateManaged = useMutation(api.merch.activateManagedCatalog);
  const setSourceMode = useMutation(api.merch.setSourceMode);
  const [activating, setActivating] = useState(false);
  const [sourceToast, setSourceToast] = useState<string | null>(null);

  const handleEdit = (id: Id<"merchProducts">) => {
    setEditId(id);
    setActiveTab("detail");
    setView("editor");
  };

  const handleCreate = () => {
    setEditId(null);
    setActiveTab("detail");
    setView("editor");
  };

  const handleBack = () => {
    setView("list");
    setEditId(null);
  };

  const handleCreated = (id: Id<"merchProducts">) => {
    setEditId(id);
  };

  const isManaged = settings?.sourceMode === "managed";

  const handleActivate = async () => {
    setActivating(true);
    try {
      await activateManaged({ adminToken });
      setSourceToast("Managed catalog activated. Public pages now use Convex data.");
    } catch (err) {
      setSourceToast(extractErrorMessage(err, "Activation failed"));
    } finally {
      setActivating(false);
      setTimeout(() => setSourceToast(null), 4000);
    }
  };

  const handleDeactivate = async () => {
    setActivating(true);
    try {
      await setSourceMode({ adminToken, sourceMode: "static_fallback" });
      setSourceToast("Reverted to static fallback. Public pages use static data.");
    } catch (err) {
      setSourceToast(extractErrorMessage(err, "Deactivation failed"));
    } finally {
      setActivating(false);
      setTimeout(() => setSourceToast(null), 4000);
    }
  };

  if (view === "editor") {
    return (
      <MerchEditor
        productId={editId}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onBack={handleBack}
        onCreated={handleCreated}
      />
    );
  }

  return (
    <div>
      {sourceToast && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {sourceToast}
        </div>
      )}

      {/* Source Mode Banner */}
      {settings ? (
        <div
          className={
            "mb-6 flex flex-wrap items-center justify-between gap-3 rounded-xl border p-4 " +
            (isManaged
              ? "border-emerald-200 bg-emerald-50"
              : "border-amber-200 bg-amber-50")
          }
        >
          <div className="flex items-center gap-3">
            {!isManaged && <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600" />}
            <div>
              <p className="text-sm font-bold text-[var(--ink)]">
                Source Mode:{" "}
                <span className={isManaged ? "text-emerald-700" : "text-amber-700"}>
                  {isManaged ? "Managed (Convex)" : "Static Fallback"}
                </span>
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {isManaged
                  ? "Public pages use managed products from Convex."
                  : "Public pages use local static data. Activate to show managed products."}
              </p>
            </div>
          </div>
          <div className="flex gap-2">
            {isManaged ? (
              <button
                type="button"
                onClick={handleDeactivate}
                disabled={activating}
                className="inline-flex items-center gap-2 rounded-lg border border-amber-300 bg-white px-3 py-1.5 text-xs font-bold text-amber-700 hover:bg-amber-100 disabled:opacity-50"
              >
                {activating ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Deactivate
              </button>
            ) : (
              <button
                type="button"
                onClick={handleActivate}
                disabled={activating}
                className="inline-flex items-center gap-2 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
              >
                {activating ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Activate Managed
              </button>
            )}
          </div>
        </div>
      ) : null}

      {/* Homepage Showcase */}
      <div className="mb-6">
        <HomepageShowcaseSection
          products={products ?? undefined}
          settings={settings ?? undefined}
          adminToken={adminToken}
          onEdit={handleEdit}
        />
      </div>

      <MerchProductList
        products={products ?? undefined}
        summary={summary ?? undefined}
        loading={products === undefined}
        onEdit={handleEdit}
        onCreate={handleCreate}
      />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Homepage Showcase Section
// ---------------------------------------------------------------------------

const AUTOPLAY_OPTIONS = [
  { value: 4000, label: "4 Detik" },
  { value: 6000, label: "6 Detik" },
  { value: 8000, label: "8 Detik" },
  { value: 10000, label: "10 Detik" },
  { value: 12000, label: "12 Detik" },
];

function HomepageShowcaseSection({
  products,
  settings,
  adminToken,
  onEdit,
}: {
  products: ProductSummary[] | undefined;
  settings: {
    sourceMode: string;
    landingAutoplayEnabled: boolean;
    landingAutoplayIntervalMs: number;
  } | undefined;
  adminToken: string;
  onEdit: (id: Id<"merchProducts">) => void;
}) {
  const [expanded, setExpanded] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile">("desktop");
  const [previewSlide, setPreviewSlide] = useState(0);

  const setShowOnLanding = useMutation(api.merch.setShowOnLanding);
  const setLandingSortOrder = useMutation(api.merch.setLandingSortOrder);
  const updateAutoplay = useMutation(api.merch.updateLandingAutoplaySettings);

  const [autoplayEnabled, setAutoplayEnabled] = useState(settings?.landingAutoplayEnabled ?? true);
  const [autoplayInterval, setAutoplayInterval] = useState(settings?.landingAutoplayIntervalMs ?? 6000);
  const [autoplayDirty, setAutoplayDirty] = useState(false);
  const [savingAutoplay, setSavingAutoplay] = useState(false);
  const [busy, setBusy] = useState<Record<string, boolean>>({});

  useEffect(() => {
    if (settings) {
      setAutoplayEnabled(settings.landingAutoplayEnabled);
      setAutoplayInterval(settings.landingAutoplayIntervalMs);
    }
  }, [settings]);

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
    if (!p.isVisible) return { ok: false, reason: "Produk tidak visible" };
    if (p.archivedAt) return { ok: false, reason: "Produk diarsipkan" };
    if (!p.hasCover) return { ok: false, reason: "Belum ada cover" };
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

  const handleSaveAutoplay = async () => {
    setSavingAutoplay(true);
    try {
      await updateAutoplay({ adminToken, landingAutoplayEnabled: autoplayEnabled, landingAutoplayIntervalMs: autoplayInterval });
      setAutoplayDirty(false);
      showToast("Pengaturan autoplay disimpan");
    } catch (err) {
      showToast(extractErrorMessage(err, "Gagal menyimpan"));
    } finally {
      setSavingAutoplay(false);
    }
  };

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
              {settings?.sourceMode === "managed"
                ? "Produk yang tampil di halaman utama"
                : "Aktifkan managed catalog untuk mengatur homepage"}
            </p>
          </div>
        </div>
        <ChevronRight
          className={`h-4 w-4 text-[var(--ink-muted)] transition-transform ${expanded ? "rotate-90" : ""}`}
        />
      </button>

      {/* Content */}
      {expanded && (
        <div className="border-t border-[var(--line)] p-4 space-y-6">
          {/* Readiness Warning */}
          {settings?.sourceMode !== "managed" && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-3">
              <p className="text-xs font-semibold text-amber-700">
                Source mode masih static fallback. Homepage hanya akan menampilkan managed products setelah aktivasi.
              </p>
            </div>
          )}

          {/* Summary */}
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Dipilih</p>
              <p className="mt-1 text-lg font-black text-[var(--ink)]">{selectedLandingProducts.length}</p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Featured</p>
              <p className="mt-1 text-sm font-bold text-[var(--ink)] truncate">
                {featuredProduct?.name ?? "Tidak ada"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Autoplay</p>
              <p className="mt-1 text-sm font-bold text-[var(--ink)]">
                {autoplayEnabled ? "Aktif" : "Nonaktif"}
              </p>
            </div>
            <div className="rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Interval</p>
              <p className="mt-1 text-sm font-bold text-[var(--ink)]">
                {autoplayInterval / 1000} Detik
              </p>
            </div>
          </div>

          {/* Autoplay Settings */}
          <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Pengaturan Slide
            </p>
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="flex items-center gap-3">
                <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
                  <input
                    type="checkbox"
                    checked={autoplayEnabled}
                    onChange={(e) => { setAutoplayEnabled(e.target.checked); setAutoplayDirty(true); }}
                    className="h-4 w-4 rounded border-[var(--line-strong)]"
                  />
                  Slide Otomatis
                </label>
                <p className="text-xs text-[var(--ink-muted)]">
                  Produk homepage akan berpindah otomatis jika lebih dari satu produk dipilih.
                </p>
              </div>
              <div className="flex items-center gap-3">
                <label className="text-sm font-medium text-[var(--ink)]">Durasi Per Slide</label>
                <select
                  value={autoplayInterval}
                  onChange={(e) => { setAutoplayInterval(Number(e.target.value)); setAutoplayDirty(true); }}
                  className="h-9 rounded-lg border border-[var(--line)] bg-white px-2 text-sm text-[var(--ink)]"
                >
                  {AUTOPLAY_OPTIONS.map((opt) => (
                    <option key={opt.value} value={opt.value}>{opt.label}</option>
                  ))}
                </select>
              </div>
            </div>
            {autoplayDirty && (
              <button
                type="button"
                onClick={handleSaveAutoplay}
                disabled={savingAutoplay}
                className="mt-3 inline-flex items-center gap-2 rounded-lg bg-[var(--action)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--action-hover)] disabled:opacity-50"
              >
                {savingAutoplay ? <Loader2 className="h-3 w-3 animate-spin" /> : null}
                Simpan Pengaturan
              </button>
            )}
          </div>

          {/* Product Selection */}
          <div>
            <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Semua Produk ({eligibleProducts.length} tersedia, {selectedLandingProducts.length} dipilih)
            </p>
            <div className="space-y-2">
              {eligibleProducts.map((p) => {
                const eligibility = canSelectLanding(p);
                const isSelected = p.showOnLanding;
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
                      <p className="text-sm font-bold text-[var(--ink)] truncate">{p.name}</p>
                      <p className="text-[11px] text-[var(--ink-muted)]">
                        {p.category} {p.isFeatured && "· Featured"}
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
                    </div>
                  </div>
                );
              })}
              {eligibleProducts.length === 0 && (
                <p className="text-sm text-[var(--ink-muted)]">Belum ada produk yang tersedia.</p>
              )}
            </div>
          </div>

          {/* Preview */}
          {selectedLandingProducts.length > 0 && (
            <div className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
              <div className="mb-3 flex items-center justify-between">
                <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Preview</p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setPreviewSlide(Math.max(0, previewSlide - 1))}
                    disabled={previewSlide === 0}
                    className="rounded-lg border border-[var(--line)] bg-white p-1 text-[var(--ink-muted)] disabled:opacity-30"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <span className="text-xs text-[var(--ink-muted)]">
                    {previewSlide + 1}/{selectedLandingProducts.length}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPreviewSlide(Math.min(selectedLandingProducts.length - 1, previewSlide + 1))}
                    disabled={previewSlide === selectedLandingProducts.length - 1}
                    className="rounded-lg border border-[var(--line)] bg-white p-1 text-[var(--ink-muted)] disabled:opacity-30"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              </div>
              <div
                className={
                  "overflow-hidden rounded-xl border border-[var(--line)] bg-white " +
                  (previewMode === "mobile" ? "mx-auto max-w-[320px]" : "")
                }
              >
                {selectedLandingProducts[previewSlide] && (
                  <div className="flex flex-col sm:flex-row">
                    <div className="aspect-[4/5] sm:w-1/2 bg-[var(--surface-frame)]">
                      {selectedLandingProducts[previewSlide].coverUrl ? (
                        <img
                          src={selectedLandingProducts[previewSlide].coverUrl!}
                          alt=""
                          className="h-full w-full object-cover"
                        />
                      ) : (
                        <div className="flex h-full items-center justify-center p-4 bg-[var(--landing-dark)]">
                          <p className="text-xs text-white/60">No cover</p>
                        </div>
                      )}
                    </div>
                    <div className="flex-1 p-4 flex flex-col justify-center gap-2">
                      <p className="text-[11px] font-semibold uppercase tracking-wider text-[var(--ink-muted)]">
                        {selectedLandingProducts[previewSlide].category}
                      </p>
                      <p className="text-lg font-black text-[var(--ink)]">
                        {selectedLandingProducts[previewSlide].name}
                      </p>
                      <p className="text-xs text-[var(--ink-secondary)]">
                        {selectedLandingProducts[previewSlide].status === "available"
                          ? "Tersedia"
                          : selectedLandingProducts[previewSlide].status === "coming_soon"
                            ? "Coming Soon"
                            : "In Development"}
                      </p>
                    </div>
                  </div>
                )}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Product List
// ---------------------------------------------------------------------------

function MerchProductList({
  products,
  summary,
  loading,
  onEdit,
  onCreate,
}: {
  products: ProductSummary[] | undefined;
  summary: Summary | undefined;
  loading: boolean;
  onEdit: (id: Id<"merchProducts">) => void;
  onCreate: () => void;
}) {
  const navigate = useNavigate();
  const [filterStatus, setFilterStatus] = useState<string>("all");
  const [filterVisibility, setFilterVisibility] = useState<string>("all");
  const [searchQuery, setSearchQuery] = useState("");
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const adminToken = getAdminToken() ?? "";

  const setVisibility = useMutation(api.merch.setVisibility);
  const setFeatured = useMutation(api.merch.setFeatured);
  const archiveProduct = useMutation(api.merch.archiveProduct);
  const restoreProduct = useMutation(api.merch.restoreProduct);

  const [busy, setBusy] = useState<Record<string, boolean>>({});

  const doAction = async (action: string, fn: () => Promise<unknown>) => {
    setBusy((prev) => ({ ...prev, [action]: true }));
    try {
      await fn();
      setToastMsg("Berhasil");
    } catch (err) {
      setToastMsg(extractErrorMessage(err, "Gagal"));
    } finally {
      setBusy((prev) => ({ ...prev, [action]: false }));
      setTimeout(() => setToastMsg(null), 3000);
    }
  };

  let filtered = products ?? [];
  if (searchQuery.trim()) {
    const q = searchQuery.toLowerCase();
    filtered = filtered.filter((p) => p.name.toLowerCase().includes(q) || p.slug.includes(q));
  }
  if (filterStatus !== "all") {
    filtered = filtered.filter((p) => p.status === filterStatus);
  }
  if (filterVisibility === "visible") {
    filtered = filtered.filter((p) => p.isVisible && !p.archivedAt);
  } else if (filterVisibility === "hidden") {
    filtered = filtered.filter((p) => !p.isVisible && !p.archivedAt);
  } else if (filterVisibility === "archived") {
    filtered = filtered.filter((p) => p.archivedAt);
  }

  return (
    <div>
      {toastMsg && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {toastMsg}
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-wrap items-start justify-between gap-4">
        <div>
          <p className="text-sm text-[var(--ink-secondary)]">
            Kelola produk, gambar, status, dan tampilan Merch Pak Login Pak.
          </p>
        </div>
        <button
          type="button"
          onClick={onCreate}
          className="inline-flex min-h-11 items-center gap-2 rounded-xl bg-[var(--action)] px-5 py-2.5 text-sm font-bold text-white hover:bg-[var(--action-hover)]"
        >
          <Plus className="h-4 w-4" /> Tambah Produk
        </button>
      </div>

      {/* Summary */}
      {summary && !loading && (
        <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <SummaryCard label="Total Produk" value={summary.total} />
          <SummaryCard label="Tampil di Website" value={summary.visible} />
          <SummaryCard label="Coming Soon" value={summary.comingSoon} />
          <SummaryCard label="Belum Punya Cover" value={summary.noCover} />
        </div>
      )}

      {/* Filters */}
      <div className="mb-4 flex flex-wrap gap-3">
        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Cari produk..."
          className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)]"
        />
        <select
          value={filterStatus}
          onChange={(e) => setFilterStatus(e.target.value)}
          className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
        >
          <option value="all">Semua Status</option>
          {STATUS_OPTIONS.map((o) => (
            <option key={o.value} value={o.value}>{o.label}</option>
          ))}
        </select>
        <select
          value={filterVisibility}
          onChange={(e) => setFilterVisibility(e.target.value)}
          className="h-10 rounded-xl border border-[var(--line)] bg-[var(--surface)] px-3 text-sm text-[var(--ink)]"
        >
          <option value="all">Semua Visibilitas</option>
          <option value="visible">Tampil</option>
          <option value="hidden">Tersembunyi</option>
          <option value="archived">Diarsipkan</option>
        </select>
      </div>

      {/* Table */}
      {loading ? (
        <div className="flex items-center justify-center py-12">
          <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
        </div>
      ) : filtered.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center">
          <p className="text-lg font-bold text-[var(--ink)]">
            {products?.length === 0 ? "Belum Ada Produk" : "Tidak Ada Hasil"}
          </p>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            {products?.length === 0
              ? "Tambahkan produk pertama untuk memulai."
              : "Coba ubah filter atau kata kunci."}
          </p>
          {products?.length === 0 && (
            <button
              type="button"
              onClick={onCreate}
              className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[var(--action)] px-4 py-2 text-sm font-bold text-white"
            >
              <Plus className="h-4 w-4" /> Tambah Produk
            </button>
          )}
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-[var(--line)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                <th className="px-3 py-3">Produk</th>
                <th className="px-3 py-3">Kategori</th>
                <th className="px-3 py-3">Status</th>
                <th className="px-3 py-3">Tampil</th>
                <th className="px-3 py-3">Featured</th>
                <th className="px-3 py-3">Urutan</th>
                <th className="px-3 py-3">Aksi</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((p) => (
                <tr
                  key={String(p._id)}
                  className="border-b border-[var(--line)] transition-colors hover:bg-[var(--surface-frame)]"
                >
                  <td className="px-3 py-3">
                    <div className="flex items-center gap-3">
                      <div className="h-10 w-10 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-frame)]">
                        {p.coverUrl ? (
                          <img src={p.coverUrl} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <div className="flex h-full items-center justify-center">
                            <ImageIcon className="h-4 w-4 text-[var(--ink-muted)]" />
                          </div>
                        )}
                      </div>
                      <div className="min-w-0">
                        <p className="font-bold text-[var(--ink)] truncate">{p.name}</p>
                        <p className="text-[11px] text-[var(--ink-muted)]">/{p.slug}</p>
                      </div>
                    </div>
                  </td>
                  <td className="px-3 py-3 text-[var(--ink-secondary)] capitalize">{p.category}</td>
                  <td className="px-3 py-3">
                    <span className="rounded-full bg-[var(--surface-frame)] px-2 py-0.5 text-[11px] font-semibold text-[var(--ink-secondary)]">
                      {STATUS_LABEL[p.status] ?? p.status}
                    </span>
                  </td>
                  <td className="px-3 py-3">
                    {p.archivedAt ? (
                      <span className="text-[var(--ink-muted)]">Archived</span>
                    ) : p.isVisible ? (
                      <span className="text-emerald-600">Ya</span>
                    ) : (
                      <span className="text-[var(--ink-muted)]">Tidak</span>
                    )}
                  </td>
                  <td className="px-3 py-3">{p.isFeatured ? <Star className="h-4 w-4 text-amber-500" /> : null}</td>
                  <td className="px-3 py-3 text-[var(--ink-muted)]">{p.sortOrder}</td>
                  <td className="px-3 py-3">
                    <div className="flex flex-wrap gap-1">
                      <ActionButton
                        label="Edit"
                        onClick={() => onEdit(p._id)}
                        disabled={busy[`edit-${p._id}`]}
                      />
                      {!p.archivedAt ? (
                        <>
                          <ActionButton
                            label={p.isVisible ? "Sembunyikan" : "Tampilkan"}
                            onClick={() => doAction(`vis-${p._id}`, () => setVisibility({ adminToken, id: p._id, isVisible: !p.isVisible }))}
                            disabled={busy[`vis-${p._id}`]}
                            icon={p.isVisible ? EyeOff : Eye}
                          />
                          <ActionButton
                            label={p.isFeatured ? "Unfeature" : "Featured"}
                            onClick={() => doAction(`feat-${p._id}`, () => setFeatured({ adminToken, id: p._id, isFeatured: !p.isFeatured }))}
                            disabled={busy[`feat-${p._id}`]}
                            icon={p.isFeatured ? StarOff : Star}
                          />
                          <ActionButton
                            label="Archive"
                            onClick={() => doAction(`arch-${p._id}`, () => archiveProduct({ adminToken, id: p._id }))}
                            disabled={busy[`arch-${p._id}`]}
                            icon={Archive}
                          />
                        </>
                      ) : (
                        <ActionButton
                          label="Restore"
                          onClick={() => doAction(`rest-${p._id}`, () => restoreProduct({ adminToken, id: p._id }))}
                          disabled={busy[`rest-${p._id}`]}
                          icon={RotateCcw}
                        />
                      )}
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function SummaryCard({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">{label}</p>
      <p className="mt-1 text-2xl font-black text-[var(--ink)]">{value}</p>
    </div>
  );
}

function ActionButton({
  label,
  onClick,
  disabled,
  icon: Icon,
}: {
  label: string;
  onClick: () => void;
  disabled?: boolean;
  icon?: React.ComponentType<{ className?: string }>;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] transition-colors hover:bg-[var(--surface-frame)] hover:text-[var(--ink)] disabled:opacity-50"
    >
      {Icon && <Icon className="h-3 w-3" />}
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Editor
// ---------------------------------------------------------------------------

const EMPTY_PRODUCT: MerchDraft = {
  slug: "",
  name: "",
  category: "apparel",
  status: "in_development",
  shortDescription: "",
  description: null,
  story: null,
  priceAmount: null,
  priceLabel: null,
  sizeLabels: [],
  sizeGuideText: null,
  materials: null,
  careInstructions: null,
  productionNote: null,
  isVisible: false,
  isFeatured: false,
  sortOrder: 0,
  archivedAt: null,
};

function MerchEditor({
  productId,
  activeTab,
  onTabChange,
  onBack,
  onCreated,
}: {
  productId: Id<"merchProducts"> | null;
  activeTab: "detail" | "media" | "preview";
  onTabChange: (tab: "detail" | "media" | "preview") => void;
  onBack: () => void;
  onCreated?: (id: Id<"merchProducts">) => void;
}) {
  const adminToken = getAdminToken() ?? "";
  const existingProduct = useQuery(
    api.merch.getAdminById,
    productId ? { adminToken, id: productId } : "skip",
  );
  const [draft, setDraft] = useState<MerchDraft>(EMPTY_PRODUCT);
  const [dirty, setDirty] = useState(false);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const createProduct = useMutation(api.merch.createProduct);
  const updateProduct = useMutation(api.merch.updateProduct);

  useEffect(() => {
    if (existingProduct && productId) {
      setDraft({
        slug: existingProduct.slug,
        name: existingProduct.name,
        category: existingProduct.category,
        status: existingProduct.status,
        shortDescription: existingProduct.shortDescription,
        description: existingProduct.description,
        story: existingProduct.story,
        priceAmount: existingProduct.priceAmount,
        priceLabel: existingProduct.priceLabel,
        sizeLabels: existingProduct.sizeLabels,
        sizeGuideText: existingProduct.sizeGuideText,
        materials: existingProduct.materials,
        careInstructions: existingProduct.careInstructions,
        productionNote: existingProduct.productionNote,
        isVisible: existingProduct.isVisible,
        isFeatured: existingProduct.isFeatured,
        sortOrder: existingProduct.sortOrder,
        archivedAt: existingProduct.archivedAt,
      });
    }
  }, [existingProduct, productId]);

  const showToast = (msg: string) => {
    setToast(msg);
    if (toastTimer.current) clearTimeout(toastTimer.current);
    toastTimer.current = setTimeout(() => setToast(null), 3000);
  };

  const updateField = <K extends keyof MerchDraft>(key: K, value: MerchDraft[K]) => {
    setDraft((prev) => ({ ...prev, [key]: value }));
    setDirty(true);
    setErrors((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
  };

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!draft.name.trim()) errs.name = "Nama produk wajib diisi.";
    if (!draft.slug.trim()) errs.slug = "Slug wajib diisi.";
    if (draft.sortOrder < 0) errs.sortOrder = "Urutan harus >= 0.";
    if (draft.priceAmount !== null && draft.priceAmount < 0) errs.priceAmount = "Harga tidak boleh negatif.";
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async (publish = false) => {
    if (saving) return;
    if (!validate()) return;
    setSaving(true);
    try {
      const payload = buildProductPayload(draft, adminToken);
      payload.isVisible = publish ? true : draft.isVisible;

      if (productId) {
        await updateProduct({ ...payload, id: productId });
        setDirty(false);
        showToast(publish ? "Produk dipublikasikan" : "Disimpan");
      } else {
        const result = await createProduct(payload);
        onCreated?.(result._id);
        setDirty(false);
        showToast(publish ? "Produk dipublikasikan" : "Disimpan");
      }
    } catch (err) {
      const msg = extractErrorMessage(err, "Gagal menyimpan");
      showToast(msg);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {toast && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      {/* Header */}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-[var(--line)] text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
          >
            <ChevronLeft className="h-4 w-4" />
          </button>
          <div>
            <h2 className="text-lg font-bold text-[var(--ink)]">
              {productId ? "Edit Produk" : "Produk Baru"}
            </h2>
            {dirty && (
              <p className="text-xs font-semibold text-amber-600">Ada perubahan yang belum disimpan</p>
            )}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => handleSave(false)}
            disabled={saving}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-[var(--line)] px-4 py-2 text-sm font-bold text-[var(--ink)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            Simpan Draft
          </button>
          <button
            type="button"
            onClick={() => handleSave(true)}
            disabled={saving}
            className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-[var(--action)] px-4 py-2 text-sm font-bold text-white hover:bg-[var(--action-hover)] disabled:opacity-50"
          >
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
            {productId ? "Update" : "Publish"}
          </button>
        </div>
      </div>

      {/* Tabs */}
      <div className="mb-6 flex gap-1 border-b border-[var(--line)]">
        {(["detail", "media", "preview"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => onTabChange(tab)}
            className={
              "px-4 py-3 text-sm font-bold transition-colors " +
              (activeTab === tab
                ? "border-b-2 border-[var(--ink)] text-[var(--ink)]"
                : "text-[var(--ink-muted)] hover:text-[var(--ink)]")
            }
          >
            {tab === "detail" ? "Detail" : tab === "media" ? "Media" : "Preview"}
          </button>
        ))}
      </div>

      {/* Content */}
      {activeTab === "detail" && (
        <DetailTab draft={draft} updateField={updateField} errors={errors} />
      )}
      {activeTab === "media" && productId && (
        <MediaTab productId={productId} />
      )}
      {activeTab === "media" && !productId && (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center">
          <p className="text-sm text-[var(--ink-secondary)]">Simpan produk terlebih dahulu sebelum menambahkan media.</p>
        </div>
      )}
      {activeTab === "preview" && productId && (
        <PreviewTab productId={productId} />
      )}
      {activeTab === "preview" && !productId && (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center">
          <p className="text-sm text-[var(--ink-secondary)]">Simpan produk terlebih dahulu untuk melihat preview.</p>
        </div>
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Detail Tab
// ---------------------------------------------------------------------------

function DetailTab({
  draft,
  updateField,
  errors,
}: {
  draft: MerchDraft;
  updateField: <K extends keyof MerchDraft>(key: K, value: MerchDraft[K]) => void;
  errors: Record<string, string>;
}) {
  return (
    <div className="grid gap-6 sm:grid-cols-2">
      <div className="space-y-4">
        <FieldGroup label="Informasi Produk">
          <TextField
            label="Nama Produk"
            value={draft.name}
            onChange={(v) => updateField("name", v)}
            error={errors.name}
            required
          />
          <TextField
            label="Slug"
            value={draft.slug}
            onChange={(v) => updateField("slug", v.toLowerCase().replace(/[^a-z0-9-]/g, "-"))}
            error={errors.slug}
            required
          />
          <SelectField
            label="Kategori"
            value={draft.category}
            options={CATEGORY_OPTIONS}
            onChange={(v) => updateField("category", v)}
          />
          <SelectField
            label="Status"
            value={draft.status}
            options={STATUS_OPTIONS}
            onChange={(v) => updateField("status", v)}
          />
        </FieldGroup>

        <FieldGroup label="Deskripsi">
          <TextAreaField
            label="Deskripsi Singkat"
            value={draft.shortDescription}
            onChange={(v) => updateField("shortDescription", v)}
            error={errors.shortDescription}
            rows={2}
          />
          <TextAreaField
            label="Deskripsi Lengkap"
            value={draft.description ?? ""}
            onChange={(v) => updateField("description", v || null)}
            rows={4}
          />
          <TextAreaField
            label="Cerita Produk"
            value={draft.story ?? ""}
            onChange={(v) => updateField("story", v || null)}
            rows={3}
          />
        </FieldGroup>

        <FieldGroup label="Harga">
          <TextField
            label="Harga (Rp)"
            type="number"
            value={draft.priceAmount !== null ? String(draft.priceAmount) : ""}
            onChange={(v) => updateField("priceAmount", v ? parseInt(v, 10) : null)}
            error={errors.priceAmount}
          />
          <TextField
            label="Label Harga"
            value={draft.priceLabel ?? ""}
            onChange={(v) => updateField("priceLabel", v || null)}
          />
        </FieldGroup>
      </div>

      <div className="space-y-4">
        <FieldGroup label="Ukuran">
          <SizeInput
            labels={draft.sizeLabels}
            onChange={(labels) => updateField("sizeLabels", labels)}
          />
          <TextAreaField
            label="Panduan Ukuran"
            value={draft.sizeGuideText ?? ""}
            onChange={(v) => updateField("sizeGuideText", v || null)}
            rows={2}
          />
        </FieldGroup>

        <FieldGroup label="Material & Perawatan">
          <TextAreaField
            label="Bahan"
            value={draft.materials ?? ""}
            onChange={(v) => updateField("materials", v || null)}
            rows={2}
          />
          <TextAreaField
            label="Instruksi Perawatan"
            value={draft.careInstructions ?? ""}
            onChange={(v) => updateField("careInstructions", v || null)}
            rows={2}
          />
          <TextAreaField
            label="Catatan Produksi"
            value={draft.productionNote ?? ""}
            onChange={(v) => updateField("productionNote", v || null)}
            rows={2}
          />
        </FieldGroup>

        <FieldGroup label="Pengaturan Tampilan">
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={draft.isVisible}
                onChange={(e) => updateField("isVisible", e.target.checked)}
                className="h-4 w-4 rounded border-[var(--line-strong)]"
              />
              Tampilkan di Website
            </label>
          </div>
          <div className="flex items-center gap-3">
            <label className="flex items-center gap-2 text-sm font-medium text-[var(--ink)]">
              <input
                type="checkbox"
                checked={draft.isFeatured}
                onChange={(e) => updateField("isFeatured", e.target.checked)}
                className="h-4 w-4 rounded border-[var(--line-strong)]"
              />
              Featured Product
            </label>
          </div>
          <TextField
            label="Urutan Tampil"
            type="number"
            value={String(draft.sortOrder)}
            onChange={(v) => updateField("sortOrder", parseInt(v, 10) || 0)}
            error={errors.sortOrder}
          />
        </FieldGroup>
      </div>
    </div>
  );
}

function FieldGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
      <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">{label}</p>
      <div className="space-y-3">{children}</div>
    </div>
  );
}

function TextField({
  label,
  value,
  onChange,
  error,
  type = "text",
  required,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  type?: string;
  required?: boolean;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
        {label} {required && <span className="text-rose-500">*</span>}
      </label>
      <input
        type={type}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={
          "mt-1 h-10 w-full rounded-xl border bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)] " +
          (error ? "border-rose-300" : "border-[var(--line)]")
        }
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

function TextAreaField({
  label,
  value,
  onChange,
  error,
  rows = 3,
}: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  error?: string;
  rows?: number;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[var(--ink-secondary)]">{label}</label>
      <textarea
        value={value}
        onChange={(e) => onChange(e.target.value)}
        rows={rows}
        className={
          "mt-1 w-full rounded-xl border bg-[var(--surface-frame)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)] resize-y " +
          (error ? "border-rose-300" : "border-[var(--line)]")
        }
      />
      {error && <p className="mt-1 text-xs text-rose-600">{error}</p>}
    </div>
  );
}

function SelectField({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: string;
  options: { value: string; label: string }[];
  onChange: (v: string) => void;
}) {
  return (
    <div>
      <label className="block text-xs font-semibold text-[var(--ink-secondary)]">{label}</label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)] focus:outline-2 focus:outline-[var(--ring)]"
      >
        {options.map((o) => (
          <option key={o.value} value={o.value}>{o.label}</option>
        ))}
      </select>
    </div>
  );
}

function SizeInput({
  labels,
  onChange,
}: {
  labels: string[];
  onChange: (labels: string[]) => void;
}) {
  const [input, setInput] = useState("");
  const addSize = () => {
    const v = input.trim().toUpperCase();
    if (v && !labels.includes(v)) {
      onChange([...labels, v]);
    }
    setInput("");
  };
  return (
    <div>
      <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Ukuran Tersedia</label>
      <div className="mt-1 flex flex-wrap gap-1.5">
        {labels.map((s) => (
          <span key={s} className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-2 py-1 text-xs font-medium text-[var(--ink-secondary)]">
            {s}
            <button
              type="button"
              onClick={() => onChange(labels.filter((l) => l !== s))}
              className="text-[var(--ink-muted)] hover:text-rose-500"
            >
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="mt-1 flex gap-1">
        <input
          type="text"
          value={input}
          onChange={(e) => setInput(e.target.value.toUpperCase())}
          onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); addSize(); } }}
          placeholder="Tambah ukuran..."
          className="h-8 flex-1 rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] px-2 text-xs text-[var(--ink)] placeholder:text-[var(--ink-muted)]"
        />
        <button
          type="button"
          onClick={addSize}
          className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--surface-frame)] text-[var(--ink-secondary)] hover:text-[var(--ink)]"
        >
          <Plus className="h-3 w-3" />
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Media Tab
// ---------------------------------------------------------------------------

function MediaTab({ productId }: { productId: Id<"merchProducts"> }) {
  const adminToken = getAdminToken() ?? "";
  const [uploading, setUploading] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const product = useQuery(api.merch.getProductWithImages, { adminToken, id: productId });
  const generateUploadUrl = useMutation(api.merch.generateUploadUrl);
  const attachImage = useMutation(api.merch.attachImage);
  const removeImage = useMutation(api.merch.removeImage);
  const reorderImages = useMutation(api.merch.reorderImages);

  const handleUpload = async (file: File, role: "cover" | "gallery") => {
    if (!file.type.startsWith("image/")) {
      setToast("File harus berupa gambar.");
      setTimeout(() => setToast(null), 3000);
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      setToast("Ukuran gambar maksimal 5MB.");
      setTimeout(() => setToast(null), 3000);
      return;
    }

    setUploading(true);
    try {
      const uploadUrl = (await generateUploadUrl({ adminToken })) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error("Upload gagal.");
      const { storageId } = (await res.json()) as { storageId: Id<"_storage"> };
      await attachImage({ adminToken, productId, storageId, role });
      setToast("Gambar berhasil diupload");
    } catch (err) {
      setToast(extractErrorMessage(err, "Upload gagal"));
    } finally {
      setUploading(false);
      setTimeout(() => setToast(null), 3000);
    }
  };

  const handleRemove = async (imageId: Id<"merchProductImages">) => {
    try {
      await removeImage({ adminToken, imageId });
      setToast("Gambar dihapus");
    } catch (err) {
      setToast(extractErrorMessage(err, "Gagal menghapus"));
    }
    setTimeout(() => setToast(null), 3000);
  };

  const handleReorder = async (imageIds: Id<"merchProductImages">[]) => {
    try {
      await reorderImages({ adminToken, productId, imageIds });
    } catch (err) {
      setToast(extractErrorMessage(err, "Gagal mengatur urutan"));
      setTimeout(() => setToast(null), 3000);
    }
  };

  const coverImages = product?.images?.filter((img) => img.role === "cover") ?? [];
  const galleryImages = product?.images?.filter((img) => img.role === "gallery") ?? [];

  return (
    <div className="space-y-6">
      {toast && (
        <div className="rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white">{toast}</div>
      )}

      {/* Cover */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Cover Image</p>
          {!product && <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-muted)]" />}
        </div>
        <div className="flex flex-wrap gap-3">
          {coverImages.length > 0 ? coverImages.map((img) => (
            <div key={String(img._id)} className="relative h-32 w-32 overflow-hidden rounded-xl border border-[var(--line)]">
              {img.url ? (
                <img src={img.url} alt={img.alt} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center bg-[var(--surface-frame)]">
                  <ImageIcon className="h-6 w-6 text-[var(--ink-muted)]" />
                </div>
              )}
              <button
                type="button"
                onClick={() => handleRemove(img._id)}
                className="absolute right-1 top-1 rounded-lg bg-black/50 p-1 text-white hover:bg-black/70"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          )) : (
            <div className="flex h-32 w-32 items-center justify-center rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)]">
              <p className="text-[11px] text-[var(--ink-muted)]">Cover belum tersedia</p>
            </div>
          )}
          <UploadButton
            uploading={uploading}
            onClick={() => fileInputRef.current?.click()}
          />
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*"
            className="hidden"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleUpload(file, "cover");
              e.target.value = "";
            }}
          />
        </div>
      </div>

      {/* Gallery */}
      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="flex items-center justify-between mb-3">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Gallery</p>
          <div className="flex gap-1">
            <button
              type="button"
              onClick={() => {
                const ids = [...galleryImages, ...coverImages].map((img) => img._id);
                if (ids.length > 0) handleReorder(ids);
              }}
              className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
            >
              Atur Urutan
            </button>
          </div>
        </div>
        <div className="flex flex-wrap gap-3">
          {galleryImages.map((img, index) => (
            <div key={String(img._id)} className="relative h-24 w-24 overflow-hidden rounded-xl border border-[var(--line)]">
              <span className="absolute left-1 top-1 rounded bg-black/50 px-1.5 py-0.5 text-[10px] text-white">
                {index + 1}
              </span>
              {img.url ? (
                <img src={img.url} alt={img.alt} className="h-full w-full object-cover" />
              ) : (
                <div className="flex h-full items-center justify-center bg-[var(--surface-frame)]">
                  <ImageIcon className="h-5 w-5 text-[var(--ink-muted)]" />
                </div>
              )}
              <button
                type="button"
                onClick={() => handleRemove(img._id)}
                className="absolute right-1 top-1 rounded-lg bg-black/50 p-1 text-white hover:bg-black/70"
              >
                <Trash2 className="h-3 w-3" />
              </button>
            </div>
          ))}
          <UploadButton
            uploading={uploading}
            onClick={() => {
              const input = document.createElement("input");
              input.type = "file";
              input.accept = "image/*";
              input.onchange = (e) => {
                const file = (e.target as HTMLInputElement).files?.[0];
                if (file) handleUpload(file, "gallery");
              };
              input.click();
            }}
          />
        </div>
      </div>
    </div>
  );
}

function UploadButton({
  uploading,
  onClick,
}: {
  uploading: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={uploading}
      className="inline-flex h-32 w-32 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-[var(--line-strong)] bg-[var(--surface-frame)] text-[var(--ink-muted)] transition-colors hover:border-[var(--ink-muted)] hover:text-[var(--ink-secondary)] disabled:opacity-50"
    >
      {uploading ? (
        <Loader2 className="h-6 w-6 animate-spin" />
      ) : (
        <>
          <Upload className="h-6 w-6" />
          <span className="text-[11px] font-medium">Upload</span>
        </>
      )}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Preview Tab
// ---------------------------------------------------------------------------

function PreviewTab({ productId }: { productId: Id<"merchProducts"> }) {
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
