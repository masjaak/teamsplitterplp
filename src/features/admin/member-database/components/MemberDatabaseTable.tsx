import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery, useConvex, usePaginatedQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Database, Search, Eye, X, Pencil, Download } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { EXPORT_COLUMNS, toCsv, buildExportFilename, type ExportMode } from "@/lib/member-admin";
import { type MemberStatus } from "@/lib/member-import";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import {
  ALL_FILTER_VALUE,
  toSelectFilterValue,
  fromSelectStatusValue,
  fromSelectImportValue,
} from "@/lib/admin-member-select";
import { type MemberRowDto } from "./../types";
import { downloadCsv } from "./../model";
import { StatusBadge } from "./MemberDatabasePresentation";
import { DetailDrawer, RowEditDrawer } from "./MemberDrawers";

function useDebouncedValue(value: string, delayMs = 300) {
  const [debounced, setDebounced] = useState(value);
  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delayMs);
    return () => window.clearTimeout(timer);
  }, [delayMs, value]);
  return debounced;
}

const STATUS_FILTERS: { value: "" | MemberStatus; label: string }[] = [
  { value: "", label: "Semua status" },
  { value: "unclaimed", label: "Unclaimed" },
  { value: "duplicate", label: "Duplicate" },
  { value: "needs_review", label: "Needs review" },
  { value: "claimed", label: "Claimed" },
  { value: "inactive", label: "Inactive" },
];

export function MemberDatabaseTable({
  importFilter,
  onChangeImportFilter,
}: {
  importFilter: string | null;
  onChangeImportFilter: (id: string | null) => void;
}) {
  const adminToken = getAdminToken();
  const [search, setSearch] = useState("");
  const debouncedSearch = useDebouncedValue(search);
  const [status, setStatus] = useState<"" | MemberStatus>("");
  const [detail, setDetail] = useState<MemberRowDto | null>(null);
  const [editRow, setEditRow] = useState<MemberRowDto | null>(null);
  const [exporting, setExporting] = useState(false);

  const recordExport = useAdminMutation(anyApi.memberDatabaseAdmin.recordCsvExport);
  const convex = useConvex();

  const imports = useQuery(
    anyApi.memberDatabase.listMemberImports,
    adminToken ? { adminToken } : "skip",
  ) as Array<{ _id: string; fileName: string }> | undefined;

  const filters = {
    search: debouncedSearch.trim() || undefined,
    status: status || undefined,
    importId: (importFilter as never) || undefined,
  };

  const paginated = usePaginatedQuery(
    anyApi.memberDatabase.listMemberDatabaseRows,
    adminToken
      ? {
          adminToken,
          ...filters,
        }
      : "skip",
    { initialNumItems: 50 },
  );
  const rows = paginated.results as MemberRowDto[];
  const loading = paginated.status === "LoadingFirstPage";
  const slowLoading = useSlowLoading(loading);

  async function handleExport() {
    if (!adminToken) return;
    setExporting(true);
    try {
      const mode: ExportMode = importFilter
        ? "import"
        : status === "duplicate"
          ? "duplicates"
          : status === "needs_review"
            ? "needs-review"
            : status || search.trim()
              ? "filtered"
              : "all";
      const data = (await convex.query(anyApi.memberDatabaseAdmin.listMemberRowsForExport, {
        adminToken,
        ...filters,
      })) as { rows: Array<Record<string, unknown>> };
      if (data.rows.length === 0) {
        toast.error("Tidak ada baris untuk diexport.");
        return;
      }
      const csv = toCsv(data.rows as Array<Record<string, unknown>>, EXPORT_COLUMNS as never);
      downloadCsv(buildExportFilename(mode, new Date()), csv);
      await recordExport({ mode, rowCount: data.rows.length });
      toast.success("CSV berhasil disiapkan.");
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal export CSV."));
    } finally {
      setExporting(false);
    }
  }

  return (
    <section className="soft-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <Database className="h-5 w-5 text-[var(--ink)]" />
          <h2 className="text-base font-bold text-[var(--ink)]">Member Database</h2>
        </div>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || rows.length === 0}
          className="soft-button-secondary gap-1.5 text-xs disabled:opacity-50"
          title="Download backup data member saat ini."
        >
          <Download className="h-3.5 w-3.5" /> {exporting ? "Menyiapkan…" : "Export CSV"}
        </button>
      </div>
      <p className="mt-1 text-xs text-[var(--ink-muted)]">
        Data tersimpan di Convex. Email & nomor HP cuma kelihatan di sini (admin).
      </p>

      {importFilter && (
        <div className="mt-3 inline-flex items-center gap-2 rounded-full bg-[var(--surface-frame)] px-3 py-1 text-xs">
          <span className="text-[var(--ink-secondary)]">Filter: import terpilih</span>
          <button
            type="button"
            onClick={() => onChangeImportFilter(null)}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      {/* Filters */}
      <div className="mt-4 grid gap-2 sm:grid-cols-4">
        <label className="relative sm:col-span-2">
          <Search className="pointer-events-none absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Cari nama, nickname, ID, kota, email, HP…"
            className="soft-input w-full pl-10!"
          />
        </label>
        <SoftSelect
          value={toSelectFilterValue(status)}
          onValueChange={(value) => setStatus(fromSelectStatusValue(value) as "" | MemberStatus)}
          triggerClassName="w-full"
        >
          {STATUS_FILTERS.map((s) => (
            <SoftSelectItem key={s.value || ALL_FILTER_VALUE} value={s.value || ALL_FILTER_VALUE}>
              {s.label}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <SoftSelect
          value={toSelectFilterValue(importFilter)}
          onValueChange={(value) => onChangeImportFilter(fromSelectImportValue(value))}
          triggerClassName="w-full"
        >
          <SoftSelectItem value={ALL_FILTER_VALUE}>Semua import</SoftSelectItem>
          {(imports ?? []).map((imp) => (
            <SoftSelectItem key={imp._id} value={imp._id}>
              {imp.fileName}
            </SoftSelectItem>
          ))}
        </SoftSelect>
      </div>

      {loading && slowLoading && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">Memuat data member…</p>
      )}

      {!loading && rows.length === 0 && (
        <p className="mt-4 text-sm text-[var(--ink-muted)]">
          Belum ada data member. Upload spreadsheet di atas untuk mulai.
        </p>
      )}

      {rows.length > 0 && (
        <>
          <div className="mt-4 overflow-x-auto rounded-xl border border-[var(--line)]">
            <table className="w-full text-left text-xs">
              <thead className="bg-[var(--surface-frame)] text-[var(--ink-muted)]">
                <tr>
                  <th className="px-2 py-2">Nama Lengkap</th>
                  <th className="px-2 py-2">Nama Panggilan</th>
                  <th className="px-2 py-2">ID MLBB</th>
                  <th className="px-2 py-2">No. WhatsApp</th>
                  <th className="px-2 py-2">Role</th>
                  <th className="px-2 py-2">Hero Utama</th>
                  <th className="px-2 py-2">Range Umur</th>
                  <th className="px-2 py-2">Domisili</th>
                  <th className="px-2 py-2">Email</th>
                  <th className="px-2 py-2">Status</th>
                  <th className="px-2 py-2">Aksi</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row) => (
                  <tr key={row._id} className="border-t border-[var(--line)]">
                    <td className="px-2 py-1.5 text-[var(--ink)]">{row.displayName ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.mlbbNickname ?? row.plpUsername ?? "—"}</td>
                    <td className="px-2 py-1.5 font-medium text-[var(--ink)]">
                      {row.mlbbId ?? "—"}
                    </td>
                    <td className="px-2 py-1.5">
                      {row.phone ? (
                        <a
                          href={`https://wa.me/${row.phone}`}
                          target="_blank"
                          rel="noreferrer"
                          className="text-[var(--action)] hover:underline"
                          title="Buka WhatsApp (kontak manual no-show)"
                        >
                          {row.phone}
                        </a>
                      ) : (
                        "—"
                      )}
                    </td>
                    <td className="px-2 py-1.5">{row.role ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.mainHero ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.ageRange ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.city ?? "—"}</td>
                    <td className="px-2 py-1.5">{row.email ?? "—"}</td>
                    <td className="px-2 py-1.5">
                      <StatusBadge status={row.status} />
                    </td>
                    <td className="px-2 py-1.5">
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setDetail(row)}
                          className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          title="Lihat detail (email, HP, raw)"
                        >
                          <Eye className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditRow(row)}
                          className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
                          title="Edit data member"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex items-center justify-between text-xs text-[var(--ink-muted)]">
            <span>Menampilkan {rows.length} baris terurut terbaru</span>
            {paginated.status === "CanLoadMore" && (
              <button
                type="button"
                onClick={() => paginated.loadMore(50)}
                className="soft-button-secondary text-xs"
              >
                Muat lebih banyak
              </button>
            )}
          </div>
        </>
      )}

      {detail && <DetailDrawer row={detail} onClose={() => setDetail(null)} />}
      {editRow && <RowEditDrawer row={editRow} onClose={() => setEditRow(null)} />}
    </section>
  );
}
