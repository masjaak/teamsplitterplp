import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery, useConvex, usePaginatedQuery } from "convex/react";
import { anyApi } from "convex/server";
import { Eye, X, Pencil, Download } from "lucide-react";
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
import { useDebouncedValue } from "@/hooks/useDebouncedValue";
import {
  AdminNote,
  AdminRecordTable,
  type AdminRecordColumn,
} from "@/features/admin/shared/AdminPage";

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

  const columns: AdminRecordColumn<MemberRowDto>[] = [
    { header: "Member", kind: "title", cell: (row) => row.displayName ?? "—" },
    { header: "Identitas", cell: (row) => <MemberIdentity row={row} /> },
    { header: "Status", cell: (row) => <StatusBadge status={row.status} /> },
    {
      header: "Aksi",
      kind: "actions",
      cell: (row) => (
        <>
          <button
            type="button"
            onClick={() => setDetail(row)}
            aria-label={`Detail ${row.displayName ?? row.mlbbId ?? "member"}`}
            title="Lihat detail (email, HP, raw)"
            className="soft-button-secondary min-h-11 gap-1.5 text-xs"
          >
            <Eye className="h-3.5 w-3.5" aria-hidden="true" /> Detail
          </button>
          <button
            type="button"
            onClick={() => setEditRow(row)}
            aria-label={`Edit ${row.displayName ?? row.mlbbId ?? "member"}`}
            title="Edit data member"
            className="soft-button-secondary min-h-11 gap-1.5 text-xs"
          >
            <Pencil className="h-3.5 w-3.5" aria-hidden="true" /> Edit
          </button>
        </>
      ),
    },
  ];

  return (
    <section className="space-y-4">
      <p className="text-xs text-[var(--ink-secondary)]">
        Data tersimpan di Convex. Email & nomor HP cuma kelihatan di sini (admin).
      </p>

      {importFilter && (
        <div className="inline-flex items-center gap-2 rounded-full bg-[var(--surface-subtle)] px-3 py-1 text-xs">
          <span className="text-[var(--ink-secondary)]">Filter: import terpilih</span>
          <button
            type="button"
            onClick={() => onChangeImportFilter(null)}
            aria-label="Hapus filter import"
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-3 w-3" />
          </button>
        </div>
      )}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto] lg:items-end">
        <label className="grid gap-1.5">
          <span className="text-sm font-semibold text-[var(--ink)]">Cari</span>
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Nama, nickname, ID, kota, email, HP"
            className="soft-input w-full"
          />
        </label>
        <fieldset className="grid min-w-0 gap-1.5">
          <legend className="mb-1.5 text-sm font-semibold text-[var(--ink)]">Filter</legend>
          <div className="grid gap-2 sm:grid-cols-2">
            <SoftSelect
              value={toSelectFilterValue(status)}
              onValueChange={(value) =>
                setStatus(fromSelectStatusValue(value) as "" | MemberStatus)
              }
              triggerClassName="w-full"
            >
              {STATUS_FILTERS.map((s) => (
                <SoftSelectItem
                  key={s.value || ALL_FILTER_VALUE}
                  value={s.value || ALL_FILTER_VALUE}
                >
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
        </fieldset>
        <button
          type="button"
          onClick={handleExport}
          disabled={exporting || rows.length === 0}
          className="soft-button-secondary min-h-12 gap-1.5 disabled:opacity-50"
          title="Download backup data member saat ini."
        >
          <Download className="h-4 w-4" aria-hidden="true" />{" "}
          {exporting ? "Menyiapkan…" : "Ekspor CSV"}
        </button>
      </div>

      <AdminRecordTable
        label="Data member"
        columns={columns}
        rows={loading ? undefined : rows}
        rowKey={(row) => row._id}
        template="minmax(0,1fr) minmax(0,1.6fr) minmax(0,0.7fr) 13rem"
        loadingText={
          slowLoading ? "Memuat data member… (lebih lama dari biasanya)" : "Memuat data member…"
        }
        emptyText="Belum ada data member. Upload spreadsheet di atas untuk mulai."
      />

      {rows.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--ink-secondary)]">
          <span>Menampilkan {rows.length} baris terurut terbaru · 50 baris per halaman</span>
          {paginated.status === "CanLoadMore" && (
            <button
              type="button"
              onClick={() => paginated.loadMore(50)}
              className="soft-button-secondary min-h-11 text-xs"
            >
              Muat lebih banyak
            </button>
          )}
        </div>
      )}

      <AdminNote title="Batas ekspor">
        Ekspor CSV mengikuti filter yang aktif. Periksa cakupan sebelum mengunduh.
      </AdminNote>

      {detail && <DetailDrawer row={detail} onClose={() => setDetail(null)} />}
      {editRow && <RowEditDrawer row={editRow} onClose={() => setEditRow(null)} />}
    </section>
  );
}

function MemberIdentity({ row }: { row: MemberRowDto }) {
  return (
    <>
      <span className="block">
        {row.mlbbNickname ?? row.plpUsername ?? "—"} · ID {row.mlbbId ?? "—"}
      </span>
      <span className="mt-1 block text-xs">
        {row.phone ? (
          <a
            href={`https://wa.me/${row.phone}`}
            target="_blank"
            rel="noreferrer"
            className="text-[var(--action)] underline"
            title="Buka WhatsApp (kontak manual no-show)"
          >
            {row.phone}
          </a>
        ) : (
          "WhatsApp —"
        )}{" "}
        · {row.email ?? "Email —"}
      </span>
      <span className="mt-1 block text-xs">
        {row.role ?? "—"} · {row.mainHero ?? "—"} · {row.ageRange ?? "—"} · {row.city ?? "—"}
      </span>
    </>
  );
}
