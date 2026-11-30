import { Link } from "@tanstack/react-router";
import { useMemo, useState } from "react";
import { Trophy } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { AdminShell } from "@/components/admin/AdminNav";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { getAdminToken } from "@/lib/admin-auth";
import { TournamentPanel } from "./TournamentBracketPanel";
import { AdminNote, AdminPageHeader } from "@/features/admin/shared/AdminPage";

type SourceMode = "tournament" | "legacy";

export function BracketMatchContent() {
  const adminToken = getAdminToken() ?? "";
  const [source, setSource] = useState<SourceMode>("tournament");
  const rows = useQuery(anyApi.tournaments.list, { adminToken }) as any[] | undefined;
  const rooms = useQuery(anyApi.rooms.listRooms) as any[] | undefined;
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [selectedStageId, setSelectedStageId] = useState<string | null>(null);
  const [legacyRoomCode, setLegacyRoomCode] = useState<string | null>(null);

  const selectedTournament = useMemo(
    () => rows?.find((r: any) => r._id === selectedId) ?? null,
    [rows, selectedId],
  );

  const bracket = useQuery(
    anyApi.tournaments.getPublishedBracket,
    selectedTournament && selectedStageId
      ? { tournamentId: selectedTournament._id, stageId: selectedStageId }
      : "skip",
  ) as any;

  function handleSourceChange(newSource: string) {
    if (newSource === "legacy") {
      setSource("legacy");
      setSelectedId(null);
      setSelectedStageId(null);
    } else {
      setSource("tournament");
      setLegacyRoomCode(null);
    }
  }

  function handleTournamentSelect(id: string, stageId: string | null) {
    setSelectedId(id);
    setSelectedStageId(stageId);
  }

  return (
    <AdminShell currentPath="/admin/bracket-match">
      <div className="space-y-6 font-['PLP_Member_Interface']">
        <AdminPageHeader title="Bracket Match" />
        <section className="grid gap-1.5">
          <label htmlFor="bracket-source" className="text-sm font-semibold text-[var(--ink)]">
            Sumber bracket
          </label>
          <SoftSelect id="bracket-source" value={source} onValueChange={handleSourceChange}>
            <SoftSelectItem value="tournament">Tournament Aktif</SoftSelectItem>
            <SoftSelectItem value="legacy">Bracket Legacy</SoftSelectItem>
          </SoftSelect>
          <p className="text-sm text-[var(--ink-secondary)]">
            Tournament Aktif memakai stage tournament. Bracket Legacy membuka bracket room-scoped
            lama tanpa mengubah engine-nya.
          </p>
        </section>

        {source === "tournament" && (
          <TournamentPanel
            rows={rows}
            selectedId={selectedId}
            selectedStageId={selectedStageId}
            selectedTournament={selectedTournament}
            bracket={bracket}
            onSelectTournament={handleTournamentSelect}
            onSelectStage={setSelectedStageId}
          />
        )}

        {source === "legacy" && (
          <LegacyPanel
            rooms={rooms}
            legacyRoomCode={legacyRoomCode}
            onSelectRoom={setLegacyRoomCode}
          />
        )}
        <AdminNote title="Hasil dan jadwal terpisah">
          Hasil dan jadwal disimpan terpisah. Tinjau match yang dipilih sebelum mengubahnya.
        </AdminNote>
      </div>
    </AdminShell>
  );
}

function LegacyPanel({
  rooms,
  legacyRoomCode,
  onSelectRoom,
}: {
  rooms: any[] | undefined;
  legacyRoomCode: string | null;
  onSelectRoom: (code: string | null) => void;
}) {
  const availableRooms = useMemo(() => {
    if (!rooms) return [];
    return rooms
      .filter((r: any) => r.status !== "archived")
      .sort((a: any, b: any) => (b.createdAt ?? 0) - (a.createdAt ?? 0));
  }, [rooms]);

  if (rooms === undefined) {
    return (
      <div className="soft-card mx-auto max-w-2xl p-6 text-center text-sm text-[var(--ink-muted)]">
        Memuat room…
      </div>
    );
  }

  if (availableRooms.length === 0) {
    return (
      <section className="soft-card border-dashed p-6 text-center">
        <Trophy className="mx-auto h-10 w-10 text-[var(--ink-muted)]" />
        <h2 className="mt-4 font-semibold">Belum ada room yang tersedia.</h2>
        <p className="mt-1 text-sm text-[var(--ink-muted)]">
          Legacy bracket membutuhkan room dengan pemain terdaftar.
        </p>
        <Button asChild className="mt-4">
          <Link to="/admin">Ke Admin Dashboard</Link>
        </Button>
      </section>
    );
  }

  return (
    <section className="soft-card p-4 sm:p-5">
      <h2 className="mb-1 font-semibold">Pilih Bracket Legacy.</h2>
      <p className="mb-3 text-sm text-[var(--ink-muted)]">
        Setiap card mewakili bracket kompatibilitas yang masih terikat ke room lama.
      </p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {availableRooms.map((room: any) => {
          const isSelected = room.roomCode === legacyRoomCode;
          return (
            <button
              key={room._id}
              type="button"
              onClick={() => onSelectRoom(room.roomCode)}
              className={`rounded-xl border p-4 text-left text-sm transition-colors ${
                isSelected
                  ? "border-[var(--ink)] bg-[var(--surface-frame)]"
                  : "border-[var(--line)] bg-[var(--surface)] hover:border-[var(--ink-muted)]"
              }`}
            >
              <div className="flex items-start justify-between gap-2">
                <span className="truncate font-semibold">Bracket Legacy · {room.title}</span>
                <Badge variant="outline" className="shrink-0">
                  {room.status}
                </Badge>
              </div>
              <p className="mt-2 text-xs text-[var(--ink-muted)]">
                Sumber: Legacy · room {room.roomCode}
              </p>
            </button>
          );
        })}
      </div>
      {legacyRoomCode && (
        <div className="mt-5 border-t border-[var(--line)] pt-5 text-center">
          <p className="mb-3 text-sm text-[var(--ink-muted)]">
            Buka halaman Legacy Bracket untuk mengelola bracket room{" "}
            <strong>{legacyRoomCode}</strong>.
          </p>
          <Button asChild>
            <Link to="/admin/bracket/$roomCode" params={{ roomCode: legacyRoomCode }}>
              <Trophy /> Buka Legacy Bracket
            </Link>
          </Button>
        </div>
      )}
    </section>
  );
}
