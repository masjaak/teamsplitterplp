import { useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Plus, Check, X, AlertTriangle, MoveUp, MoveDown, Settings2 } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { EditVariantForm, VariantForm } from "./MerchVariantForms";

// ---------------------------------------------------------------------------
// Varian & Harga Tab
// ---------------------------------------------------------------------------

export function VariantTab({ productId }: { productId: Id<"merchProducts"> }) {
  const adminToken = getAdminToken() ?? "";
  const variants = useQuery(api.merchVariants.getVariantsByProduct, { adminToken, productId });
  const product = useQuery(api.merch.getProductWithImages, { adminToken, id: productId });
  const createVariant = useMutation(api.merchVariants.createVariant);
  const updateVariant = useMutation(api.merchVariants.updateVariant);
  const setVariantActive = useMutation(api.merchVariants.setVariantActive);
  const reorderVariants = useMutation(api.merchVariants.reorderVariants);
  const generateFromSizes = useMutation(api.merchVariants.generateVariantsFromSizes);
  const setProductOrderable = useMutation(api.merch.setProductOrderable);

  const [toast, setToast] = useState<string | null>(null);
  const [editingVariant, setEditingVariant] = useState<{ _id: Id<"merchProductVariants"> } | null>(null);
  const [showCreateForm, setShowCreateForm] = useState(false);
  const [busy, setBusy] = useState(false);

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const doAction = async (label: string, fn: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await fn();
      showToast(label);
    } catch (err) {
      showToast(extractErrorMessage(err, "Gagal"));
    } finally {
      setBusy(false);
    }
  };

  const handleReorder = async (variantIds: Id<"merchProductVariants">[]) => {
    await doAction("Urutan disimpan", () => reorderVariants({ adminToken, productId, variantIds }));
  };

  const handleGenerateFromSizes = async () => {
    await doAction("Varian draft dibuat", () => generateFromSizes({ adminToken, productId }));
  };

  const handleToggleActive = async (id: Id<"merchProductVariants">, isActive: boolean) => {
    await doAction(isActive ? "Varian diaktifkan" : "Varian dinonaktifkan", () =>
      setVariantActive({ adminToken, id, isActive }),
    );
  };

  const list = variants ?? [];
  const sizeLabels = product?.sizeLabels ?? [];
  const hasSizeLabels = sizeLabels.length > 0;
  const hasVariants = list.length > 0;
  const canGenerateFromSizes = hasSizeLabels;

  const readinessItems = [
    { label: "Produk visible", ok: product?.isVisible ?? false },
    { label: "Tidak diarsipkan", ok: !product?.archivedAt },
    { label: "Status Available", ok: product?.status === "available" },
    { label: "Cover tersedia", ok: (product?.images ?? []).some((i) => i.role === "cover") },
    { label: "Ada varian aktif", ok: list.some((v) => v.isActive) },
    { label: "Semua varian aktif punya harga", ok: list.filter((v) => v.isActive).every((v) => v.effectivePrice !== null) },
    { label: "SKU valid", ok: list.every((v) => v.sku && v.sku.length > 0) },
  ];

  const readinessOk = readinessItems.every((r) => r.ok);
  const isOrderable = product?.isOrderable ?? false;

  return (
    <div className="space-y-6">
      {toast && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <p className="mb-3 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Kesiapan Pemesanan</p>
        <div className="space-y-2">
          {readinessItems.map((item) => (
            <div key={item.label} className="flex items-center gap-2 text-sm">
              {item.ok ? (
                <Check className="h-4 w-4 shrink-0 text-emerald-500" />
              ) : (
                <X className="h-4 w-4 shrink-0 text-rose-400" />
              )}
              <span className={item.ok ? "text-[var(--ink)]" : "text-[var(--ink-secondary)]"}>{item.label}</span>
            </div>
          ))}
        </div>
        <div className="mt-3 flex items-center gap-3">
          {isOrderable ? (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-3 py-1 text-xs font-bold text-emerald-700">
                <Check className="h-3 w-3" /> Aktif untuk Keranjang
              </span>
              <button
                type="button"
                onClick={() => doAction("Dinonaktifkan", () => setProductOrderable({ adminToken, id: productId, isOrderable: false }))}
                disabled={busy}
                className="rounded-lg border border-rose-200 px-3 py-1 text-xs font-semibold text-rose-600 hover:bg-rose-50 disabled:opacity-50"
              >
                Nonaktifkan dari Keranjang
              </button>
            </>
          ) : (
            <>
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-xs font-bold text-amber-700">
                <AlertTriangle className="h-3 w-3" /> Belum Aktif
              </span>
              <button
                type="button"
                onClick={() => doAction("Diaktifkan", () => setProductOrderable({ adminToken, id: productId, isOrderable: true }))}
                disabled={busy || !readinessOk}
                className="rounded-lg bg-emerald-600 px-3 py-1 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
              >
                Aktifkan untuk Keranjang
              </button>
              {!readinessOk && (
                <span className="text-[11px] text-[var(--ink-muted)]">Lengkapi semua persyaratan di atas</span>
              )}
            </>
          )}
        </div>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)] p-4">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">Daftar Varian</p>
          <div className="flex gap-2">
            {canGenerateFromSizes && !hasVariants && (
              <button
                type="button"
                onClick={handleGenerateFromSizes}
                disabled={busy}
                className="inline-flex items-center gap-1 rounded-lg border border-[var(--line)] px-3 py-1.5 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
              >
                <Settings2 className="h-3 w-3" /> Buat Draft dari Ukuran
              </button>
            )}
            <button
              type="button"
              onClick={() => setShowCreateForm(true)}
              disabled={busy}
              className="inline-flex items-center gap-1 rounded-lg bg-[var(--action)] px-3 py-1.5 text-xs font-bold text-white hover:bg-[var(--action-hover)] disabled:opacity-50"
            >
              <Plus className="h-3 w-3" /> Tambah Varian
            </button>
          </div>
        </div>

        {showCreateForm && (
          <VariantForm
            productId={productId}
            onClose={() => setShowCreateForm(false)}
            onSaved={() => { setShowCreateForm(false); showToast("Varian dibuat"); }}
            adminToken={adminToken}
            createVariant={createVariant}
            updateVariant={updateVariant}
            existingSkuList={list.map((v) => v.sku)}
          />
        )}

        {hasVariants ? (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead>
                <tr className="border-b border-[var(--line)] text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                  <th className="px-2 py-2">Nama</th>
                  <th className="px-2 py-2">SKU</th>
                  <th className="px-2 py-2">Ukuran</th>
                  <th className="px-2 py-2">Warna</th>
                  <th className="px-2 py-2">Harga</th>
                  <th className="px-2 py-2">Aktif</th>
                  <th className="px-2 py-2">Urutan</th>
                  <th className="px-2 py-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {list
                  .sort((a, b) => a.sortOrder - b.sortOrder)
                  .map((v, idx) => (
                    <tr
                      key={String(v._id)}
                      className="border-b border-[var(--line)] transition-colors hover:bg-[var(--surface-frame)]"
                    >
                      <td className="px-2 py-2 font-medium text-[var(--ink)]">{v.name}</td>
                      <td className="px-2 py-2 text-[var(--ink-secondary)] font-mono text-xs">{v.sku}</td>
                      <td className="px-2 py-2 text-[var(--ink-secondary)]">{v.sizeLabel ?? "-"}</td>
                      <td className="px-2 py-2 text-[var(--ink-secondary)]">{v.colorLabel ?? "-"}</td>
                      <td className="px-2 py-2">
                        {v.priceAmount !== null ? (
                          <span className="font-medium text-[var(--ink)]">{v.priceAmount.toLocaleString("id-ID")}</span>
                        ) : (
                          <span className="text-[var(--ink-muted)] italic">
                            {v.effectivePrice !== null ? `Produk ${v.effectivePrice.toLocaleString("id-ID")}` : "Kosong"}
                          </span>
                        )}
                      </td>
                      <td className="px-2 py-2">
                        {v.isActive ? (
                          <span className="text-emerald-600 text-xs font-bold">Ya</span>
                        ) : (
                          <span className="text-[var(--ink-muted)] text-xs">Tidak</span>
                        )}
                      </td>
                      <td className="px-2 py-2 text-[var(--ink-muted)] text-xs">{v.sortOrder}</td>
                      <td className="px-2 py-2">
                        <div className="flex flex-wrap gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingVariant({ _id: v._id })}
                            className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)]"
                          >
                            Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => handleToggleActive(v._id, !v.isActive)}
                            disabled={busy}
                            className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
                          >
                            {v.isActive ? "Nonaktifkan" : "Aktifkan"}
                          </button>
                          {idx > 0 && (
                            <button
                              type="button"
                              onClick={() => {
                                const ids = list.sort((a, b) => a.sortOrder - b.sortOrder).map((x) => x._id);
                                [ids[idx - 1], ids[idx]] = [ids[idx], ids[idx - 1]];
                                handleReorder(ids);
                              }}
                              disabled={busy}
                              className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
                            >
                              <MoveUp className="h-3 w-3" />
                            </button>
                          )}
                          {idx < list.length - 1 && (
                            <button
                              type="button"
                              onClick={() => {
                                const ids = list.sort((a, b) => a.sortOrder - b.sortOrder).map((x) => x._id);
                                [ids[idx], ids[idx + 1]] = [ids[idx + 1], ids[idx]];
                                handleReorder(ids);
                              }}
                              disabled={busy}
                              className="rounded-lg border border-[var(--line)] px-2 py-1 text-[11px] font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
                            >
                              <MoveDown className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="rounded-xl border border-dashed border-[var(--line-strong)] p-8 text-center">
            <p className="text-sm text-[var(--ink-secondary)]">
              {canGenerateFromSizes
                ? "Gunakan \"Buat Draft dari Ukuran\" untuk membuat varian dari ukuran yang sudah ada, atau tambah varian secara manual."
                : "Belum ada varian. Tambah varian untuk mengaktifkan pemesanan."}
            </p>
          </div>
        )}
      </div>

      {editingVariant && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40">
          <div className="w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-lg font-bold text-[var(--ink)]">Edit Varian</h3>
              <button
                type="button"
                onClick={() => setEditingVariant(null)}
                className="rounded-xl p-2 text-[var(--ink-muted)] hover:bg-[var(--surface-frame)]"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <EditVariantForm
              variant={list.find((v) => String(v._id) === String(editingVariant._id))!}
              adminToken={adminToken}
              updateVariant={updateVariant}
              existingSkuList={list.map((v) => v._id !== editingVariant._id ? v.sku : "").filter(Boolean)}
              onSaved={() => { setEditingVariant(null); showToast("Varian diperbarui"); }}
              onCancel={() => setEditingVariant(null)}
            />
          </div>
        </div>
      )}
    </div>
  );
}
