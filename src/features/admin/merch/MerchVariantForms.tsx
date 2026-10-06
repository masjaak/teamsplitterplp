import { useState } from "react";
import type { Id } from "../../../../convex/_generated/dataModel";
import { extractErrorMessage } from "@/lib/errors";

// ---------------------------------------------------------------------------
// Variant Create Form
// ---------------------------------------------------------------------------

export function VariantForm({
  productId,
  onClose,
  onSaved,
  adminToken,
  createVariant,
  updateVariant,
  existingSkuList,
}: {
  productId: Id<"merchProducts">;
  onClose: () => void;
  onSaved: () => void;
  adminToken: string;
  createVariant: any;
  updateVariant: any;
  existingSkuList: string[];
}) {
  const [sku, setSku] = useState("");
  const [name, setName] = useState("");
  const [sizeLabel, setSizeLabel] = useState("");
  const [colorLabel, setColorLabel] = useState("");
  const [priceAmount, setPriceAmount] = useState("");
  const [active, setActive] = useState(true);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!sku.trim()) errs.sku = "SKU wajib diisi.";
    if (existingSkuList.map((s) => s.toUpperCase()).includes(sku.trim().toUpperCase())) {
      errs.sku = "SKU sudah digunakan varian lain.";
    }
    if (!name.trim()) errs.name = "Nama varian wajib diisi.";
    if (priceAmount && (isNaN(Number(priceAmount)) || Number(priceAmount) < 0)) {
      errs.priceAmount = "Harga tidak valid.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (saving) return;
    if (!validate()) return;
    setSaving(true);
    try {
      await createVariant({
        adminToken,
        productId,
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        sizeLabel: sizeLabel.trim() || undefined,
        colorLabel: colorLabel.trim() || undefined,
        priceAmount: priceAmount ? parseInt(priceAmount, 10) : undefined,
        isActive: active,
      });
      onSaved();
    } catch (err) {
      setErrors({ form: extractErrorMessage(err, "Gagal menyimpan") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="mb-4 rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="mb-3 text-xs font-bold text-[var(--ink)]">Varian Baru</p>
      {errors.form && <p className="mb-2 text-xs text-rose-600">{errors.form}</p>}
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Nama Varian *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-9 w-full rounded-lg border border-[var(--line)] bg-white px-2 text-xs text-[var(--ink)]"
          />
          {errors.name && <p className="mt-0.5 text-[10px] text-rose-600">{errors.name}</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">SKU *</label>
          <input
            type="text"
            value={sku}
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            className="mt-1 h-9 w-full rounded-lg border border-[var(--line)] bg-white px-2 text-xs text-[var(--ink)] font-mono"
          />
          {errors.sku && <p className="mt-0.5 text-[10px] text-rose-600">{errors.sku}</p>}
          {!errors.sku && <p className="mt-0.5 text-[10px] text-[var(--ink-muted)]">Gunakan kode unik yang stabil.</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Ukuran</label>
          <input
            type="text"
            value={sizeLabel}
            onChange={(e) => setSizeLabel(e.target.value)}
            placeholder="Contoh: M, L, XL"
            className="mt-1 h-9 w-full rounded-lg border border-[var(--line)] bg-white px-2 text-xs text-[var(--ink)]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Warna (opsional)</label>
          <input
            type="text"
            value={colorLabel}
            onChange={(e) => setColorLabel(e.target.value)}
            placeholder="Contoh: Hitam, Putih"
            className="mt-1 h-9 w-full rounded-lg border border-[var(--line)] bg-white px-2 text-xs text-[var(--ink)]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            Harga Varian (Rp) <span className="text-[var(--ink-muted)]">— kosongkan jika ikuti harga produk</span>
          </label>
          <input
            type="number"
            value={priceAmount}
            onChange={(e) => setPriceAmount(e.target.value)}
            min="0"
            className="mt-1 h-9 w-full rounded-lg border border-[var(--line)] bg-white px-2 text-xs text-[var(--ink)]"
          />
          {errors.priceAmount && <p className="mt-0.5 text-[10px] text-rose-600">{errors.priceAmount}</p>}
        </div>
        <div className="flex items-end pb-1.5">
          <label className="flex items-center gap-2 text-xs font-medium text-[var(--ink)]">
            <input
              type="checkbox"
              checked={active}
              onChange={(e) => setActive(e.target.checked)}
              className="h-4 w-4 rounded border-[var(--line-strong)]"
            />
            Aktif
          </label>
        </div>
      </div>
      <div className="mt-3 flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex min-h-8 items-center rounded-lg bg-[var(--action)] px-3 text-xs font-bold text-white hover:bg-[var(--action-hover)] disabled:opacity-50"
        >
          {saving ? "Menyimpan..." : "Simpan"}
        </button>
        <button
          type="button"
          onClick={onClose}
          disabled={saving}
          className="inline-flex min-h-8 items-center rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
        >
          Batal
        </button>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Edit Variant Form
// ---------------------------------------------------------------------------

export function EditVariantForm({
  variant,
  adminToken,
  updateVariant,
  existingSkuList,
  onSaved,
  onCancel,
}: {
  variant: {
    _id: Id<"merchProductVariants">;
    sku: string;
    name: string;
    sizeLabel: string | null;
    colorLabel: string | null;
    priceAmount: number | null;
  };
  adminToken: string;
  updateVariant: any;
  existingSkuList: string[];
  onSaved: () => void;
  onCancel: () => void;
}) {
  const [sku, setSku] = useState(variant.sku);
  const [name, setName] = useState(variant.name);
  const [sizeLabel, setSizeLabel] = useState(variant.sizeLabel ?? "");
  const [colorLabel, setColorLabel] = useState(variant.colorLabel ?? "");
  const [priceAmount, setPriceAmount] = useState(variant.priceAmount !== null ? String(variant.priceAmount) : "");
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});

  const validate = () => {
    const errs: Record<string, string> = {};
    if (!sku.trim()) errs.sku = "SKU wajib diisi.";
    if (existingSkuList.map((s) => s.toUpperCase()).includes(sku.trim().toUpperCase())) {
      errs.sku = "SKU sudah digunakan varian lain.";
    }
    if (!name.trim()) errs.name = "Nama varian wajib diisi.";
    if (priceAmount && (isNaN(Number(priceAmount)) || Number(priceAmount) < 0)) {
      errs.priceAmount = "Harga tidak valid.";
    }
    setErrors(errs);
    return Object.keys(errs).length === 0;
  };

  const handleSave = async () => {
    if (saving) return;
    if (!validate()) return;
    setSaving(true);
    try {
      await updateVariant({
        adminToken,
        id: variant._id,
        sku: sku.trim().toUpperCase(),
        name: name.trim(),
        sizeLabel: sizeLabel.trim() || null,
        colorLabel: colorLabel.trim() || null,
        priceAmount: priceAmount ? parseInt(priceAmount, 10) : null,
      });
      onSaved();
    } catch (err) {
      setErrors({ form: extractErrorMessage(err, "Gagal menyimpan") });
    } finally {
      setSaving(false);
    }
  };

  return (
    <div>
      {errors.form && <p className="mb-2 text-xs text-rose-600">{errors.form}</p>}
      <div className="space-y-3">
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Nama Varian *</label>
          <input
            type="text"
            value={name}
            onChange={(e) => setName(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)]"
          />
          {errors.name && <p className="mt-1 text-xs text-rose-600">{errors.name}</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">SKU *</label>
          <input
            type="text"
            value={sku}
            onChange={(e) => setSku(e.target.value.toUpperCase())}
            className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)] font-mono"
          />
          {errors.sku && <p className="mt-1 text-xs text-rose-600">{errors.sku}</p>}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Ukuran</label>
          <input
            type="text"
            value={sizeLabel}
            onChange={(e) => setSizeLabel(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">Warna (opsional)</label>
          <input
            type="text"
            value={colorLabel}
            onChange={(e) => setColorLabel(e.target.value)}
            className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)]"
          />
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            Harga Varian (Rp) <span className="text-[var(--ink-muted)]">— kosongkan jika harga mengikuti harga utama produk</span>
          </label>
          <input
            type="number"
            value={priceAmount}
            onChange={(e) => setPriceAmount(e.target.value)}
            min="0"
            className="mt-1 h-10 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)]"
          />
          {errors.priceAmount && <p className="mt-1 text-xs text-rose-600">{errors.priceAmount}</p>}
        </div>
      </div>
      <div className="mt-4 flex gap-2">
        <button
          type="button"
          onClick={handleSave}
          disabled={saving}
          className="inline-flex min-h-10 items-center rounded-xl bg-[var(--action)] px-4 text-sm font-bold text-white hover:bg-[var(--action-hover)] disabled:opacity-50"
        >
          {saving ? "Menyimpan..." : "Simpan"}
        </button>
        <button
          type="button"
          onClick={onCancel}
          disabled={saving}
          className="inline-flex min-h-10 items-center rounded-xl border border-[var(--line)] px-4 text-sm font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
        >
          Batal
        </button>
      </div>
    </div>
  );
}
