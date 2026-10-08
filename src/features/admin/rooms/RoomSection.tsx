import { useState } from "react";
import { toast } from "sonner";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { canConfirmRoomDelete } from "@/lib/room-delete-confirm";
import { extractErrorMessage } from "@/lib/errors";
import {
  archiveRoom,
  buildRoomFormUrl,
  closeRoom,
  deleteRoomWithCascade,
  effectiveTeamJoinEnabled,
  finishRoom,
  joinModeStatusLabel,
  openRoom,
} from "@/lib/rooms";
import type { Room } from "@/lib/rooms";
import { formatRoomSchedule } from "@/lib/roomTime";
import type { RoomSectionProps } from "./types";
import { RoomCreateForm } from "./components/RoomCreateForm";

export { RoomEditSection } from "./components/RoomEditSection";
export { RoomStatusCard } from "./components/RoomStatusCard";

const ROOM_ACTION_BUTTON_CLASS =
  "room-action-button inline-flex items-center justify-center rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm transition hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";
const ROOM_ACTION_DESTRUCTIVE_BUTTON_CLASS =
  "room-action-button-destructive inline-flex items-center justify-center rounded-[12px] border border-red-500/40 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 shadow-sm transition hover:border-red-600/60 hover:bg-red-100 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";

export function RoomSection({
  rooms,
  selectedRoom,
  loading,
  onSelect,
  onCreated,
  onChanged,
}: RoomSectionProps) {
  const [showCreate, setShowCreate] = useState(false);
  const [busy, setBusy] = useState(false);
  // Targets the destructive cascade-delete confirm dialog. Null when
  // the dialog is closed.
  const [deleteConfirmFor, setDeleteConfirmFor] = useState<Room | null>(null);

  const liveRooms = rooms.filter((r) => r.status !== "Archived" && r.status !== "Finished");
  const finishedRooms = rooms.filter((r) => r.status === "Finished");
  const archivedRooms = rooms.filter((r) => r.status === "Archived");

  async function copy(text: string, successMsg: string) {
    try {
      await navigator.clipboard.writeText(text);
      toast.success(successMsg);
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  async function handleStatus(action: "open" | "close" | "archive" | "finish") {
    if (!selectedRoom) return;
    if (
      action === "archive" &&
      !confirm(`Archive room "${selectedRoom.title}"? Data tetap tersimpan.`)
    ) {
      return;
    }
    setBusy(true);
    try {
      if (action === "open") await openRoom(selectedRoom.id);
      else if (action === "close") await closeRoom(selectedRoom.id);
      else if (action === "finish") await finishRoom(selectedRoom.id);
      else await archiveRoom(selectedRoom.id);
      toast.success(
        action === "open"
          ? "Room dibuka."
          : action === "close"
            ? "Room ditutup."
            : action === "finish"
              ? "Room ditandai selesai."
              : "Room di-archive.",
      );
      onChanged();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update room."));
    } finally {
      setBusy(false);
    }
  }

  const formUrl = selectedRoom ? buildRoomFormUrl(selectedRoom.roomCode) : "";

  function buildAnnouncement(room: Room): string {
    const tz = room.timezoneLabel ?? "WIB";
    const matchLine = room.matchAt
      ? formatRoomSchedule(room.matchAt, tz)
      : `${room.matchTime} ${tz}`;
    const deadlineLine = room.registrationDeadlineAt
      ? formatRoomSchedule(room.registrationDeadlineAt, tz)
      : `${room.registrationDeadline} ${tz}`;
    return [
      "ROOM MABAR PAK LOGIN PAK",
      "",
      "Isi list mabar di sini:",
      buildRoomFormUrl(room.roomCode),
      "",
      `Jadwal mabar: ${matchLine}`,
      `Form ditutup: ${deadlineLine}`,
      `Zona waktu: ${tz}`,
      `Kuota: ${room.maxPlayers} player`,
      "",
      "Isi nama, nickname ML, role, rank, dan status ready.",
      "Nanti admin split team dari data yang masuk.",
    ].join("\n");
  }

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Room Pendaftaran</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Setiap mabar punya room sendiri. Player submit lewat link room, data tidak bercampur.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setShowCreate((s) => !s)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
        >
          {showCreate ? "Tutup" : "Buat Room Baru"}
        </button>
      </div>

      {showCreate && (
        <RoomCreateForm
          onCancel={() => setShowCreate(false)}
          onCreated={(id) => {
            setShowCreate(false);
            onCreated(id);
          }}
        />
      )}

      {/* Room selector */}
      {!loading && rooms.length > 0 && (
        <div className="mt-4 flex flex-col gap-2 md:flex-row md:items-center">
          <label className="text-xs text-muted-foreground md:w-32">Pilih room</label>
          <SoftSelect
            value={selectedRoom?.id ?? undefined}
            onValueChange={(v) => onSelect(v)}
            placeholder="Pilih room"
            triggerClassName="md:flex-1"
          >
            {liveRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · {r.status} · {joinModeStatusLabel(r)}
              </SoftSelectItem>
            ))}
            {finishedRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · Finished · {joinModeStatusLabel(r)}
              </SoftSelectItem>
            ))}
            {archivedRooms.map((r) => (
              <SoftSelectItem key={r.id} value={r.id}>
                {r.title} · {r.roomCode} · Archived · {joinModeStatusLabel(r)}
              </SoftSelectItem>
            ))}
          </SoftSelect>
        </div>
      )}

      {/* Selected room card */}
      {selectedRoom && (
        <div className="mt-4 rounded-lg border border-border bg-secondary/30 p-3">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <div>
              <div className="text-xs uppercase tracking-wide text-muted-foreground">
                ROOM {selectedRoom.roomCode.toUpperCase()}
              </div>
              <div className="mt-0.5 text-base font-semibold">{selectedRoom.title}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">
                Match {selectedRoom.matchTime} WIB · Form tutup {selectedRoom.registrationDeadline}{" "}
                WIB · Kuota {selectedRoom.maxPlayers}
              </div>
              <div className="mt-2">
                {/* Phase 7 — roster lock badge. Bracket status not
                    in scope here; the dedicated /admin/bracket page
                    shows the bracket-aware variant. */}
                <RosterLockBadge roomStatus={selectedRoom.status} bracketStatus={null} compact />
              </div>
            </div>
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wider ${
                effectiveTeamJoinEnabled(selectedRoom)
                  ? "border-[var(--line-strong)] text-[var(--ink-secondary)]"
                  : "border-dashed text-[var(--ink-muted)]"
              }`}
            >
              {joinModeStatusLabel(selectedRoom)}
            </span>
            <span
              className={`text-xs font-medium ${
                selectedRoom.status === "Open"
                  ? "text-foreground"
                  : selectedRoom.status === "Closed"
                    ? "text-destructive"
                    : "text-muted-foreground"
              }`}
            >
              {selectedRoom.status}
            </span>
          </div>

          <div className="mt-3 flex flex-col gap-2 md:flex-row md:items-center">
            <input
              readOnly
              className="soft-input md:flex-1 truncate"
              value={formUrl}
              onFocus={(e) => e.currentTarget.select()}
            />
            <button
              type="button"
              onClick={() => copy(formUrl, "Link room dicopy.")}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Copy Link Form
            </button>
            <button
              type="button"
              onClick={() => copy(buildAnnouncement(selectedRoom), "Pengumuman WhatsApp dicopy.")}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Copy Pengumuman WhatsApp
            </button>
          </div>

          <div className="mt-3 flex flex-wrap gap-2">
            {selectedRoom.status === "Archived" ? (
              <button
                type="button"
                onClick={() => handleStatus("open")}
                disabled={busy}
                className={ROOM_ACTION_BUTTON_CLASS}
              >
                Unarchive
              </button>
            ) : (
              <button
                type="button"
                onClick={() => handleStatus("open")}
                disabled={busy || selectedRoom.status === "Open"}
                className={ROOM_ACTION_BUTTON_CLASS}
              >
                Open Registration
              </button>
            )}
            <button
              type="button"
              onClick={() => handleStatus("close")}
              disabled={busy || selectedRoom.status !== "Open"}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Close Registration
            </button>
            <button
              type="button"
              onClick={() => handleStatus("finish")}
              disabled={
                busy || selectedRoom.status === "Archived" || selectedRoom.status === "Finished"
              }
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Tandai Selesai
            </button>
            <button
              type="button"
              onClick={() => handleStatus("archive")}
              disabled={busy || selectedRoom.status === "Archived"}
              className={ROOM_ACTION_BUTTON_CLASS}
            >
              Archive Room
            </button>
            <button
              type="button"
              onClick={() => setDeleteConfirmFor(selectedRoom)}
              disabled={busy}
              className={ROOM_ACTION_DESTRUCTIVE_BUTTON_CLASS}
              title="Hapus room + semua data terkait (player, bracket, hasil match, audit log). Konfirmasi diperlukan."
            >
              Hapus Room
            </button>
          </div>
        </div>
      )}
      {deleteConfirmFor && (
        <RoomDeleteConfirmDialog
          room={deleteConfirmFor}
          onCancel={() => setDeleteConfirmFor(null)}
          onDeleted={() => {
            setDeleteConfirmFor(null);
            onChanged();
          }}
        />
      )}
    </section>
  );
}

function RoomDeleteConfirmDialog({
  room,
  onCancel,
  onDeleted,
}: {
  room: Room;
  onCancel: () => void;
  onDeleted: () => void;
}) {
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const canDelete = canConfirmRoomDelete({
    typed,
    expected: room.roomCode,
  });

  async function confirmDelete() {
    if (!canDelete || busy) return;
    setBusy(true);
    try {
      const summary = await deleteRoomWithCascade(room.id);
      const parts: string[] = [];
      if (summary.playersDeleted) parts.push(`${summary.playersDeleted} player`);
      if (summary.bracketMatchesDeleted) parts.push(`${summary.bracketMatchesDeleted} match`);
      if (summary.bracketsDeleted) parts.push(`${summary.bracketsDeleted} bracket`);
      if (summary.auditLogsDeleted) parts.push(`${summary.auditLogsDeleted} audit log`);
      const tail = parts.length > 0 ? ` (ikut terhapus: ${parts.join(", ")})` : "";
      toast.success(`Room ${room.roomCode} dihapus${tail}.`);
      onDeleted();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal hapus room."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold text-destructive">Hapus Room</h3>
        <p className="mt-3 text-sm text-muted-foreground">
          Aksi ini akan menghapus room <strong>{room.title}</strong> (<code>{room.roomCode}</code>){" "}
          <strong>beserta semua player, bracket, hasil match, MVP, mood, dan audit log</strong> yang
          terkait. Aksi ini tidak bisa di-undo.
        </p>
        <p className="mt-3 text-sm">
          Untuk konfirmasi, ketik <code>{room.roomCode}</code> di bawah:
        </p>
        <input
          autoFocus
          value={typed}
          onChange={(e) => setTyped(e.target.value)}
          placeholder={room.roomCode}
          className="soft-input mt-2"
          aria-label="Ketik kode room untuk konfirmasi hapus"
        />
        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            disabled={busy}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm disabled:opacity-50"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={confirmDelete}
            disabled={!canDelete || busy}
            className="rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:cursor-not-allowed disabled:opacity-50"
          >
            {busy ? "Menghapus..." : "Hapus permanen"}
          </button>
        </div>
      </div>
    </div>
  );
}
