import { Link } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";
import { AdminCapabilityGate } from "@/features/admin/shared/shell/AdminCapabilityGate";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { getAdminToken } from "@/lib/admin-auth";
import { CalendarDays, CircleAlert, FilePenLine, Plus, Radio, Trophy } from "lucide-react";

type TournamentListRow = {
  _id: string;
  roomId: string;
  name: string;
  participantMode: "individual" | "team";
  formatPreset: string;
  status: string;
  participantCount: number;
  room: {
    roomCode: string;
    title: string;
    status: string;
    matchAt?: string;
    matchTime?: string;
    registrationDeadlineAt?: string;
  } | null;
  registration: { state: "open" | "closed"; reason?: string; autoCloseAt?: string } | null;
  currentStage?: { name: string; status: string };
};

const formatLabel = (value: string) =>
  value
    .replaceAll("_to_", " → ")
    .split("_")
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join(" ");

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
  const [status, setStatus] = useState("all");
  const [mode, setMode] = useState("all");
  const [format, setFormat] = useState("all");
  const [date, setDate] = useState("");
  const [archive, setArchive] = useState("active");

  const filtered = useMemo(
    () =>
      (rows ?? []).filter((row) => {
        const haystack =
          `${row.name} ${row.room?.title ?? ""} ${row.room?.roomCode ?? ""}`.toLowerCase();
        if (search && !haystack.includes(search.trim().toLowerCase())) return false;
        if (status !== "all" && row.status !== status) return false;
        if (mode !== "all" && row.participantMode !== mode) return false;
        if (format !== "all" && row.formatPreset !== format) return false;
        if (archive === "active" && row.status === "archived") return false;
        if (archive === "archived" && row.status !== "archived") return false;
        if (date && !row.room?.matchAt?.startsWith(date)) return false;
        return true;
      }),
    [archive, date, format, mode, rows, search, status],
  );
  const summary = [
    {
      label: "Active",
      value: (rows ?? []).filter((row) => row.status === "ongoing").length,
      icon: Radio,
    },
    {
      label: "Registration Open",
      value: (rows ?? []).filter((row) => row.registration?.state === "open").length,
      icon: CalendarDays,
    },
    {
      label: "Draft",
      value: (rows ?? []).filter((row) => row.status === "draft").length,
      icon: FilePenLine,
    },
    {
      label: "Completed",
      value: (rows ?? []).filter((row) => row.status === "completed").length,
      icon: Trophy,
    },
    {
      label: "Needs Attention",
      value: (rows ?? []).filter((row) => row.status === "draft" && row.participantCount < 2)
        .length,
      icon: CircleAlert,
    },
  ];

  return (
    <AdminShell currentPath="/admin/tournaments">
      <div className="space-y-6">
        <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
          <Link to="/admin" className="hover:text-[var(--ink)]">
            Dashboard
          </Link>{" "}
          / Tournament Management
        </nav>

        <nav
          aria-label="Tournament Management sections"
          data-ui-role="tournament-section-nav"
          className="flex flex-wrap gap-2 rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-2"
        >
          <Button asChild variant="default" data-ui-state="active" aria-current="page">
            <Link to="/admin/tournaments">Turnamen</Link>
          </Button>
          <Button asChild variant="ghost">
            <Link to="/admin/tournaments/rooms">Room Pendaftaran</Link>
          </Button>
        </nav>

        <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <p className="text-sm text-[var(--ink-muted)]">
              Room tetap menjadi container registration; tournament hanya dibuat saat dibutuhkan.
            </p>
          </div>
          <Button asChild className="w-full sm:w-auto">
            <Link to="/admin/tournaments/new">
              <Plus /> Buat Tournament
            </Link>
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-5">
          {summary.map(({ label, value, icon: Icon }) => (
            <div
              key={label}
              className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4"
            >
              <Icon className="h-4 w-4 text-[var(--ink-muted)]" aria-hidden="true" />
              <p className="mt-3 text-2xl font-bold">{value}</p>
              <p className="mt-1 text-xs text-[var(--ink-muted)]">{label}</p>
            </div>
          ))}
        </div>

        <section className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-6">
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Cari tournament atau room"
              aria-label="Cari tournament"
              className="xl:col-span-2"
            />
            <FilterSelect label="Status" value={status} onChange={setStatus}>
              <option value="all">Semua status</option>
              {[
                "draft",
                "registration_open",
                "registration_closed",
                "ready",
                "ongoing",
                "completed",
              ].map((value) => (
                <option key={value} value={value}>
                  {formatLabel(value)}
                </option>
              ))}
            </FilterSelect>
            <FilterSelect label="Participant mode" value={mode} onChange={setMode}>
              <option value="all">Semua mode</option>
              <option value="individual">Individual</option>
              <option value="team">Team</option>
            </FilterSelect>
            <FilterSelect label="Format" value={format} onChange={setFormat}>
              <option value="all">Semua format</option>
              {[
                "single_elimination",
                "double_elimination",
                "round_robin",
                "round_robin_to_single",
                "round_robin_to_double",
                "group_to_single",
                "group_to_double",
                "custom",
              ].map((value) => (
                <option key={value} value={value}>
                  {formatLabel(value)}
                </option>
              ))}
            </FilterSelect>
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              aria-label="Tanggal tournament"
              className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
            />
            <FilterSelect label="Archived state" value={archive} onChange={setArchive}>
              <option value="active">Non-archived</option>
              <option value="archived">Archived</option>
              <option value="all">Semua</option>
            </FilterSelect>
          </div>
        </section>

        <section className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-[920px] text-left text-sm">
              <thead className="border-b border-[var(--line)] bg-[var(--surface-frame)] text-xs text-[var(--ink-muted)]">
                <tr>
                  {[
                    "Tournament",
                    "Room",
                    "Mode",
                    "Format",
                    "Registration",
                    "Participant",
                    "Next Event",
                    "Status",
                    "",
                  ].map((heading) => (
                    <th key={heading} className="px-4 py-3 font-semibold">
                      {heading}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {filtered.map((row) => (
                  <TournamentTableRow key={row._id} row={row} />
                ))}
              </tbody>
            </table>
          </div>
          <div className="grid gap-3 p-3 md:hidden">
            {filtered.map((row) => (
              <TournamentCard key={row._id} row={row} />
            ))}
          </div>
          {rows && filtered.length === 0 && (
            <p className="p-8 text-center text-sm text-[var(--ink-muted)]">
              Tidak ada tournament yang cocok dengan filter.
            </p>
          )}
          {!rows && (
            <p className="p-8 text-center text-sm text-[var(--ink-muted)]">Memuat tournament…</p>
          )}
        </section>
      </div>
    </AdminShell>
  );
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: React.ReactNode;
}) {
  return (
    <select
      aria-label={label}
      value={value}
      onChange={(event) => onChange(event.target.value)}
      className="min-h-11 rounded-xl border border-input bg-background px-3 text-sm"
    >
      {children}
    </select>
  );
}

function TournamentTableRow({ row }: { row: TournamentListRow }) {
  return (
    <tr className="border-b border-[var(--line)] last:border-0">
      <td className="px-4 py-4 font-semibold">{row.name}</td>
      <td className="px-4 py-4">
        <p>{row.room?.title ?? "Room tidak ditemukan"}</p>
        <code className="text-xs text-[var(--ink-muted)]">{row.room?.roomCode}</code>
      </td>
      <td className="px-4 py-4 capitalize">{row.participantMode}</td>
      <td className="px-4 py-4">{formatLabel(row.formatPreset)}</td>
      <td className="px-4 py-4 capitalize">{row.registration?.state ?? "—"}</td>
      <td className="px-4 py-4">{row.participantCount}</td>
      <td className="px-4 py-4">{row.room?.matchAt ?? row.room?.matchTime ?? "—"}</td>
      <td className="px-4 py-4">
        <Badge variant="outline">{formatLabel(row.status)}</Badge>
      </td>
      <td className="px-4 py-4 text-right">
        <div className="flex justify-end gap-2">
          {row.room && (
            <Button asChild size="sm" variant="outline">
              <Link to="/admin/tournaments/rooms" search={{ room: row.room.roomCode }}>
                Kelola Room Pendaftaran
              </Link>
            </Button>
          )}
          <Button asChild size="sm" variant="default">
            <Link
              to="/admin/tournaments/$tournamentId"
              params={{ tournamentId: row._id }}
              search={{ tab: "overview" }}
            >
              Kelola Turnamen
            </Link>
          </Button>
        </div>
      </td>
    </tr>
  );
}

function TournamentCard({ row }: { row: TournamentListRow }) {
  return (
    <article className="rounded-xl border border-[var(--line)] p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <h3 className="truncate font-semibold">{row.name}</h3>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {row.room?.title} · {row.room?.roomCode}
          </p>
        </div>
        <Badge variant="outline">{formatLabel(row.status)}</Badge>
      </div>
      <dl className="mt-4 grid grid-cols-2 gap-3 text-xs">
        <div>
          <dt className="text-[var(--ink-muted)]">Mode</dt>
          <dd className="mt-1 capitalize">{row.participantMode}</dd>
        </div>
        <div>
          <dt className="text-[var(--ink-muted)]">Participant</dt>
          <dd className="mt-1">{row.participantCount}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--ink-muted)]">Format</dt>
          <dd className="mt-1">{formatLabel(row.formatPreset)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-[var(--ink-muted)]">Registration</dt>
          <dd className="mt-1 capitalize">{row.registration?.state ?? "—"}</dd>
        </div>
      </dl>
      <div className="mt-4 grid gap-2">
        <Button asChild variant="default" className="w-full">
          <Link
            to="/admin/tournaments/$tournamentId"
            params={{ tournamentId: row._id }}
            search={{ tab: "overview" }}
          >
            Kelola Turnamen
          </Link>
        </Button>
        {row.room && (
          <Button asChild variant="outline" className="w-full">
            <Link to="/admin/tournaments/rooms" search={{ room: row.room.roomCode }}>
              Kelola Room Pendaftaran
            </Link>
          </Button>
        )}
      </div>
    </article>
  );
}
