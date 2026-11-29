import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { getAdminToken } from "@/lib/admin-auth";
import { Plus, Search, X } from "lucide-react";
import type { TournamentTab } from "./TournamentWorkspaceNavigation";
import {
  ALL,
  STATUS_OPTIONS,
  ACTIVE,
  TRASH,
  matchesStatusFilter,
  FORMAT_OPTIONS,
  statusLabel,
  formatLabel,
} from "./TournamentListModel";
import type { TournamentListRow } from "./TournamentListModel";
import {
  FilterField,
  FilterChip,
  TournamentTableRow,
  TournamentEventCard,
  LoadingTableRow,
  LoadingEventCards,
} from "./TournamentListComponents";

export function TournamentListPage() {
  const [adminToken, setAdminToken] = useState<string | null>(() =>
    typeof window === "undefined" ? null : getAdminToken(),
  );
  useEffect(() => {
    const sync = () => setAdminToken(getAdminToken());
    window.addEventListener("focus", sync);
    return () => window.removeEventListener("focus", sync);
  }, []);
  if (!adminToken) {
    return (
      <AdminLoginGate
        pageTitle="Tournament Management"
        onUnlock={() => setAdminToken(getAdminToken())}
      />
    );
  }
  return (
    <AdminCapabilityGate capability="tournament_management">
      <TournamentListContent adminToken={adminToken} />
    </AdminCapabilityGate>
  );
}

function TournamentListContent({ adminToken }: { adminToken: string }) {
  const rows = useQuery(anyApi.tournaments.list, { adminToken }) as TournamentListRow[] | undefined;
  const [search, setSearch] = useState("");
  const [status, setStatus] = useState(ACTIVE);
  const [mode, setMode] = useState(ALL);
  const [format, setFormat] = useState(ALL);

  const filtered = useMemo(
    () =>
      (rows ?? []).filter((row) => {
        const haystack =
          `${row.name} ${row.room?.title ?? ""} ${row.room?.roomCode ?? ""}`.toLowerCase();
        if (search.trim() && !haystack.includes(search.trim().toLowerCase())) return false;
        if (!matchesStatusFilter(row, status)) return false;
        if (mode !== ALL && row.participantMode !== mode) return false;
        if (format !== ALL && row.formatPreset !== format) return false;
        return true;
      }),
    [format, mode, rows, search, status],
  );

  const hasFilters = Boolean(search.trim() || status !== ACTIVE || mode !== ALL || format !== ALL);
  const clearFilters = () => {
    setSearch("");
    setStatus(ACTIVE);
    setMode(ALL);
    setFormat(ALL);
  };

  return (
    <AdminShell currentPath="/admin/tournaments">
      <div className="space-y-5">
        <header className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <h2 className="text-lg font-semibold">Daftar event</h2>
            <p className="mt-1 max-w-2xl text-sm text-[var(--ink-muted)]">
              Satu event mengatur pendaftaran, peserta, format, dan lifecycle pada satu tempat.
            </p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="/admin/tournaments/new">
              <Plus /> Buat event
            </Link>
          </Button>
        </header>

        <section
          aria-label="Cari dan filter event"
          className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4 sm:p-5"
        >
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(240px,2fr)_repeat(3,minmax(160px,1fr))]">
            <label className="grid gap-1.5 xl:col-span-1">
              <span className="text-xs font-semibold text-[var(--ink-secondary)]">Cari event</span>
              <span className="relative">
                <Search
                  aria-hidden="true"
                  className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--ink-muted)]"
                />
                <Input
                  value={search}
                  onChange={(event) => setSearch(event.target.value)}
                  placeholder="Nama event, room, atau kode"
                  aria-label="Cari event"
                  className="soft-input pl-10 pr-10"
                />
                {search && (
                  <button
                    type="button"
                    onClick={() => setSearch("")}
                    aria-label="Bersihkan pencarian"
                    className="absolute right-1 top-1/2 inline-flex size-10 -translate-y-1/2 items-center justify-center rounded-lg text-[var(--ink-muted)] hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
                  >
                    <X className="size-4" aria-hidden="true" />
                  </button>
                )}
              </span>
            </label>
            <FilterField label="Status">
              <SoftSelect value={status} onValueChange={setStatus}>
                <SoftSelectItem value={ACTIVE}>Aktif (tanpa arsip)</SoftSelectItem>
                <SoftSelectItem value={ALL}>Semua status</SoftSelectItem>
                {STATUS_OPTIONS.map(([value, label]) => (
                  <SoftSelectItem key={value} value={value}>
                    {label}
                  </SoftSelectItem>
                ))}
                <SoftSelectItem value={TRASH}>Trash</SoftSelectItem>
              </SoftSelect>
            </FilterField>
            <FilterField label="Tipe event">
              <SoftSelect value={mode} onValueChange={setMode}>
                <SoftSelectItem value={ALL}>Semua tipe</SoftSelectItem>
                <SoftSelectItem value="team">5v5</SoftSelectItem>
                <SoftSelectItem value="individual">1vs1</SoftSelectItem>
              </SoftSelect>
            </FilterField>
            <FilterField label="Format">
              <SoftSelect value={format} onValueChange={setFormat}>
                <SoftSelectItem value={ALL}>Semua format</SoftSelectItem>
                {FORMAT_OPTIONS.map((value) => (
                  <SoftSelectItem key={value} value={value}>
                    {formatLabel(value)}
                  </SoftSelectItem>
                ))}
              </SoftSelect>
            </FilterField>
          </div>
          <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-[var(--line)] pt-3">
            <p className="mr-auto text-xs text-[var(--ink-muted)]">
              {rows === undefined
                ? "Memuat event…"
                : `${filtered.length} dari ${rows.length} event`}
            </p>
            {hasFilters && (
              <>
                {search.trim() && (
                  <FilterChip label={`Cari: ${search.trim()}`} onRemove={() => setSearch("")} />
                )}
                {status !== ALL && (
                  <FilterChip
                    label={status === TRASH ? "Trash" : statusLabel(status)}
                    onRemove={() => setStatus(ALL)}
                  />
                )}
                {mode !== ALL && (
                  <FilterChip
                    label={mode === "team" ? "5v5" : "1vs1"}
                    onRemove={() => setMode(ALL)}
                  />
                )}
                {format !== ALL && (
                  <FilterChip label={formatLabel(format)} onRemove={() => setFormat(ALL)} />
                )}
                <Button type="button" size="sm" variant="ghost" onClick={clearFilters}>
                  Hapus semua filter
                </Button>
              </>
            )}
          </div>
        </section>

        <section
          aria-label="Event"
          className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]"
        >
          <div className="hidden overflow-x-auto min-[1400px]:block">
            <table className="w-full min-w-[1100px] text-left text-sm">
              <thead className="border-b border-[var(--line)] bg-[var(--surface-frame)] text-xs text-[var(--ink-muted)]">
                <tr>
                  {[
                    "Event",
                    "Tipe",
                    "Status",
                    "Kuota utama",
                    "Waiting list",
                    "Format",
                    "Jadwal",
                    "Diperbarui",
                    "Langkah berikutnya",
                  ].map((heading) => (
                    <th key={heading} className="px-3 py-3 font-semibold">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <TournamentTableRow key={row._id} row={row} />
                ))}
                {rows === undefined && <LoadingTableRow />}
                {rows !== undefined && filtered.length === 0 && (
                  <tr>
                    <td
                      colSpan={9}
                      className="px-4 py-10 text-center text-sm text-[var(--ink-muted)]"
                    >
                      {rows.length === 0
                        ? "Belum ada event. Buat event pertama untuk memulai."
                        : "Tidak ada event yang cocok dengan filter."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="grid gap-3 p-3 sm:grid-cols-2 min-[1400px]:hidden">
            {filtered.map((row) => (
              <TournamentEventCard key={row._id} row={row} />
            ))}
            {rows === undefined && <LoadingEventCards />}
            {rows !== undefined && filtered.length === 0 && (
              <div className="col-span-full rounded-xl border border-dashed border-[var(--line)] p-6 text-center">
                <p className="text-sm font-semibold">
                  {rows.length === 0 ? "Belum ada event" : "Event tidak ditemukan"}
                </p>
                <p className="mt-1 text-sm text-[var(--ink-muted)]">
                  {rows.length === 0
                    ? "Buat event pertama untuk mulai menerima pendaftaran."
                    : "Ubah atau hapus filter untuk melihat event lain."}
                </p>
                {rows.length > 0 && hasFilters && (
                  <Button className="mt-4" variant="outline" onClick={clearFilters}>
                    Hapus semua filter
                  </Button>
                )}
              </div>
            )}
          </div>
        </section>
      </div>
    </AdminShell>
  );
}
