import { useNavigate } from "@tanstack/react-router";
import { useState } from "react";
import { useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { Eye, EyeOff, Plus, Star, StarOff, Archive, RotateCcw, Loader2, ImageIcon } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { type ProductSummary, type Summary } from "./types";
import { STATUS_LABEL, STATUS_OPTIONS } from "./constants";

// ---------------------------------------------------------------------------
// Product List
// ---------------------------------------------------------------------------
export function MerchProductList({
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
