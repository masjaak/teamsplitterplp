import { useState, type ReactNode } from "react";
import { Plus, X } from "lucide-react";
import { type MerchDraft } from "@/lib/admin-merch-serializer";
import { CATEGORY_OPTIONS, STATUS_OPTIONS } from "./constants";

// ---------------------------------------------------------------------------
// Detail Tab
// ---------------------------------------------------------------------------

export function DetailTab({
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
