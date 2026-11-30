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
import { Plus, X } from "lucide-react";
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
  EventCell,
  LifecycleCell,
  NextStepCell,
} from "./TournamentListComponents";
import {
  AdminNote,
  AdminPageHeader,
  AdminRecordTable,
  type AdminRecordColumn,
} from "@/features/admin/shared/AdminPage";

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
      <div className="space-y-6 font-['PLP_Member_Interface']">
        <AdminPageHeader title="Turnamen" />

        <section
          aria-label="Cari dan filter event"
          className="grid gap-3 lg:grid-cols-[minmax(0,1fr)_minmax(0,2fr)_auto] lg:items-end"
        >
          <label className="grid gap-1.5">
            <span className="text-sm font-semibold text-[var(--ink)]">Cari</span>
            <span className="relative">
              <Input
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                placeholder="Nama, kode, atau identitas"
                className="soft-input pr-10"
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
          <fieldset className="grid min-w-0 gap-1.5">
            <legend className="mb-1.5 text-sm font-semibold text-[var(--ink)]">Filter</legend>
            <div className="grid gap-3 sm:grid-cols-3">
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
              <FilterField label="Tipe">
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
          </fieldset>
          <Button asChild className="min-h-12 w-full lg:w-auto">
            <Link to="/admin/tournaments/new">
              <Plus /> Buat event
            </Link>
          </Button>
        </section>

        <nav aria-label="Bagian turnamen" className="flex flex-wrap gap-2">
          {SECTIONS.map(([to, label]) => (
            <Button key={to} asChild variant={to === "/admin/tournaments" ? "default" : "outline"}>
              <Link to={to} aria-current={to === "/admin/tournaments" ? "page" : undefined}>
                {label}
              </Link>
            </Button>
          ))}
        </nav>

        <div className="flex flex-wrap items-center gap-2">
          <p className="mr-auto text-xs text-[var(--ink-secondary)]">
            {rows === undefined ? "Memuat event…" : `${filtered.length} dari ${rows.length} event`}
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
                <FilterChip label={mode === "team" ? "5v5" : "1vs1"} onRemove={() => setMode(ALL)} />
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

        <section aria-label="Event">
          <AdminRecordTable
            label="Daftar event"
            columns={EVENT_COLUMNS}
            rows={rows === undefined ? undefined : filtered}
            rowKey={(row) => row._id}
            template="minmax(0,1.4fr) minmax(0,1fr) minmax(0,1fr)"
            loadingText="Memuat event…"
            emptyText={
              rows?.length === 0
                ? "Belum ada event. Buat event pertama untuk memulai."
                : "Tidak ada event yang cocok dengan filter."
            }
          />
        </section>

        <section aria-labelledby="tournament-workspace-title" className="space-y-2">
          <h3 id="tournament-workspace-title" className="text-xl font-semibold">
            Workspace turnamen
          </h3>
          <p className="text-sm text-[var(--ink-secondary)]">
            Ringkasan, Peserta, Format, Matches, Settings, Activity tetap tersedia.
          </p>
        </section>
        <AdminNote title="Readiness sebelum mulai">
          Periksa peserta, kesiapan format, dan roster sebelum memulai. Pendaftaran mengikuti
          status turnamen.
        </AdminNote>
      </div>
    </AdminShell>
  );
}

const SECTIONS = [
  ["/admin/tournaments", "Daftar event"],
  ["/admin/tournaments/rooms", "Room pendaftaran"],
  ["/admin/tournaments/legacy-tools", "Legacy tools"],
] as const;

const EVENT_COLUMNS: AdminRecordColumn<TournamentListRow>[] = [
  { header: "Event", kind: "title", cell: (row) => <EventCell row={row} /> },
  { header: "Lifecycle", cell: (row) => <LifecycleCell row={row} /> },
  { header: "Langkah berikutnya", kind: "actions", cell: (row) => <NextStepCell row={row} /> },
];
