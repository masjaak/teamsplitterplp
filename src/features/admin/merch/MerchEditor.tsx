import { useEffect, useState, useRef } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { ChevronLeft, Loader2 } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { buildProductPayload, type MerchDraft } from "@/lib/admin-merch-serializer";
import { DetailTab } from "./MerchDetailTab";
import { MediaTab } from "./MerchMediaTab";
import { PreviewTab } from "./MerchPreviewTab";
import { VariantTab } from "./MerchVariantTab";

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

export function MerchEditor({
  productId,
  activeTab,
  onTabChange,
  onBack,
  onCreated,
}: {
  productId: Id<"merchProducts"> | null;
  activeTab: "detail" | "media" | "preview" | "variants";
  onTabChange: (tab: "detail" | "media" | "preview" | "variants") => void;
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
  const createdProductId = useRef<Id<"merchProducts"> | null>(null);

  const createProduct = useMutation(api.merch.createProduct);
  const updateProduct = useMutation(api.merch.updateProduct);

  useEffect(() => {
    // Unsaved edits win over a refetch, e.g. after uploading media for this product.
    if (!dirty && existingProduct && productId && productId !== createdProductId.current) {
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
  }, [dirty, existingProduct, productId]);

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
        createdProductId.current = result._id;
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
        {(["detail", "media", "preview", "variants"] as const).map((tab) => (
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
            {tab === "detail" ? "Detail" : tab === "media" ? "Media" : tab === "preview" ? "Preview" : "Varian & Harga"}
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
      {activeTab === "variants" && productId && (
        <VariantTab productId={productId} />
      )}
      {activeTab === "variants" && !productId && (
        <div className="rounded-2xl border border-dashed border-[var(--line-strong)] p-12 text-center">
          <p className="text-sm text-[var(--ink-secondary)]">Simpan produk terlebih dahulu untuk mengelola varian.</p>
        </div>
      )}
    </div>
  );
}
