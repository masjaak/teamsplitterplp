import { useEffect, useState, type ReactNode } from "react";
import { toast } from "sonner";
import { anyApi } from "convex/server";
import { Upload, Trash2, X } from "lucide-react";
import { RosterLockBadge } from "@/components/admin/RosterLockBadge";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { Switch } from "@/components/ui/switch";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { canConfirmRoomDelete } from "@/lib/room-delete-confirm";
import { extractErrorMessage } from "@/lib/errors";
import { compressImageToOgSize } from "@/lib/compress-image";
import { normalizeRoomSlug, validateRoomSlug } from "@/lib/room-slug";
import {
  archiveRoom,
  buildRoomFormUrl,
  closeRoom,
  createRoom,
  deleteRoomWithCascade,
  effectiveTeamJoinEnabled,
  finishRoom,
  joinModeStatusLabel,
  openRoom,
  updateRoom,
} from "@/lib/rooms";
import type { Room } from "@/lib/rooms";
import {
  formatRoomSchedule,
  nextDefaultSchedule,
  tzOffsetForLabel,
  type EffectiveStatus,
  type TzLabel,
} from "@/lib/roomTime";
import type { RoomSectionProps } from "./types";

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

const ROOM_ACTION_BUTTON_CLASS =
  "room-action-button inline-flex items-center justify-center rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] px-3.5 py-2 text-xs font-semibold text-[var(--ink)] shadow-sm transition hover:border-[var(--ink-muted)] hover:bg-[var(--surface-frame)] active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";
const ROOM_ACTION_DESTRUCTIVE_BUTTON_CLASS =
  "room-action-button-destructive inline-flex items-center justify-center rounded-[12px] border border-red-500/40 bg-red-50 px-3.5 py-2 text-xs font-semibold text-red-700 shadow-sm transition hover:border-red-600/60 hover:bg-red-100 active:translate-y-px focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[var(--surface)] disabled:cursor-not-allowed disabled:opacity-50";

function isoToLocalDatetime(iso: string | undefined): string {
  if (!iso) return "";
  return iso.length >= 16 ? iso.slice(0, 16) : "";
}

function localDatetimeToIso(local: string, tzLabel: TzLabel): string {
  if (!local) return "";
  return `${local}:00${tzOffsetForLabel(tzLabel)}`;
}

function localTimeOnly(local: string): string {
  if (local.length < 16) return "";
  const hh = local.slice(11, 13);
  const mm = local.slice(14, 16);
  return `${hh}.${mm}`;
}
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

// Destructive cascade-delete dialog. Admin must type the room's
// roomCode exactly to enable the destructive button. Logs nothing
// to the audit table on success because the cascade also wipes
// the audit rows for this room (per spec, test-room cleanup is
// supposed to fully erase the room's data).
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

// Shared per-room team-join toggle used by both the create and edit
// forms. Keyboard accessible (Radix Switch) with a clickable label.
const TEAM_JOIN_ON_COPY = "Member dapat memilih Ikut Solo atau Bareng Teman saat mendaftar.";
const TEAM_JOIN_OFF_COPY = "Member hanya dapat mendaftar melalui Ikut Solo.";

function TeamJoinToggleField({
  id,
  checked,
  onCheckedChange,
  disabled,
}: {
  id: string;
  checked: boolean;
  onCheckedChange: (next: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
      <Switch
        id={id}
        checked={checked}
        onCheckedChange={onCheckedChange}
        disabled={disabled}
        aria-label="Izinkan Join Bareng Teman / Team"
      />
      <label htmlFor={id} className="cursor-pointer">
        <span className="block text-sm font-semibold text-[var(--ink)]">
          Izinkan Join Bareng Teman / Team
        </span>
        <span className="mt-0.5 block text-xs text-[var(--ink-secondary)]">
          {checked ? TEAM_JOIN_ON_COPY : TEAM_JOIN_OFF_COPY}
        </span>
      </label>
    </div>
  );
}

function RoomCreateForm({
  onCancel,
  onCreated,
}: {
  onCancel: () => void;
  onCreated: (id: string) => void;
}) {
  // Smart default: schedule the next 21:00 WIB that hasn't happened yet.
  const initialSchedule = nextDefaultSchedule(new Date(), "WIB");
  const [form, setForm] = useState({
    title: "Mabar Pak Login Pak",
    timezoneLabel: "WIB" as TzLabel,
    matchAtLocal: isoToLocalDatetime(initialSchedule.matchAt),
    deadlineAtLocal: isoToLocalDatetime(initialSchedule.registrationDeadlineAt),
    maxPlayers: 50,
    closedMessage: DEFAULT_CLOSED_MESSAGE,
    customRoomCode: "",
    teamJoinEnabled: true,
  });
  const [saving, setSaving] = useState(false);
  const CREATE_ROOM_TIMEOUT_MS = 20_000;

  // Live preview for the slug field.
  const normalizedSlug = normalizeRoomSlug(form.customRoomCode);
  const slugValidation =
    form.customRoomCode.trim() === "" ? { ok: true as const } : validateRoomSlug(normalizedSlug);
  const slugError = slugValidation.ok ? "" : slugValidation.error;

  const previewBase =
    typeof window !== "undefined"
      ? `${window.location.origin}/room/`
      : "https://teamsplitterplp.vercel.app/room/";

  async function submit() {
    if (!form.title.trim() || !form.matchAtLocal.trim() || !form.deadlineAtLocal.trim()) {
      toast.error("Title, jadwal mabar, dan deadline wajib diisi.");
      return;
    }
    if (form.maxPlayers < 5) {
      toast.error("Max players minimal 5.");
      return;
    }
    if (form.customRoomCode.trim() !== "" && !slugValidation.ok) {
      toast.error(slugError);
      return;
    }
    const matchAtIso = localDatetimeToIso(form.matchAtLocal, form.timezoneLabel);
    const deadlineAtIso = localDatetimeToIso(form.deadlineAtLocal, form.timezoneLabel);
    if (new Date(deadlineAtIso).getTime() >= new Date(matchAtIso).getTime()) {
      toast.error("Deadline harus sebelum jadwal mabar.");
      return;
    }
    setSaving(true);
    try {
      if (typeof navigator !== "undefined" && navigator.onLine === false) {
        throw new Error("Koneksi internet sedang offline.");
      }
      let settled = false;
      const createPromise = createRoom({
        title: form.title,
        maxPlayers: form.maxPlayers,
        closedMessage: form.closedMessage,
        customRoomCode: form.customRoomCode.trim() === "" ? undefined : normalizedSlug,
        matchAt: matchAtIso,
        registrationDeadlineAt: deadlineAtIso,
        timezoneLabel: form.timezoneLabel,
        teamJoinEnabled: form.teamJoinEnabled,
        // Keep legacy text fields populated for backward compat with any
        // older code paths that still read them.
        matchTime: localTimeOnly(form.matchAtLocal),
        registrationDeadline: localTimeOnly(form.deadlineAtLocal),
      });
      const timeoutId = window.setTimeout(() => {
        if (settled) return;
        setSaving(false);
        toast.info(
          "Create room masih diproses di staging. Tunggu sebentar, room akan muncul begitu selesai.",
        );
      }, CREATE_ROOM_TIMEOUT_MS);
      const settle = createPromise
        .then(({ id, roomCode }) => {
          settled = true;
          window.clearTimeout(timeoutId);
          toast.success(`Room ${roomCode} dibuat.`);
          onCreated(id);
        })
        .catch((e) => {
          settled = true;
          window.clearTimeout(timeoutId);
          toast.error(extractErrorMessage(e, "Gagal buat room."));
        });
      await Promise.race([
        settle,
        new Promise<void>((resolve) => {
          window.setTimeout(resolve, CREATE_ROOM_TIMEOUT_MS + 50);
        }),
      ]);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal buat room."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <SettingField label="Room Title">
        <input
          className="soft-input"
          value={form.title}
          onChange={(e) => setForm({ ...form, title: e.target.value })}
        />
      </SettingField>
      <SettingField label="Zona Waktu">
        <SoftSelect
          value={form.timezoneLabel}
          onValueChange={(v) => setForm({ ...form, timezoneLabel: v as TzLabel })}
        >
          <SoftSelectItem value="WIB">WIB (Jakarta, +07:00)</SoftSelectItem>
          <SoftSelectItem value="WITA">WITA (Makassar, +08:00)</SoftSelectItem>
          <SoftSelectItem value="WIT">WIT (Jayapura, +09:00)</SoftSelectItem>
        </SoftSelect>
      </SettingField>
      <SettingField label="Jadwal Mabar">
        <input
          type="datetime-local"
          className="soft-input"
          value={form.matchAtLocal}
          onChange={(e) => setForm({ ...form, matchAtLocal: e.target.value })}
        />
      </SettingField>
      <SettingField label="Deadline Pendaftaran">
        <input
          type="datetime-local"
          className="soft-input"
          value={form.deadlineAtLocal}
          onChange={(e) => setForm({ ...form, deadlineAtLocal: e.target.value })}
        />
      </SettingField>
      <SettingField label="Max Players">
        <input
          type="number"
          min={5}
          className="soft-input"
          value={form.maxPlayers}
          onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) || 0 })}
        />
      </SettingField>
      <SettingField label="Custom Room Link" className="md:col-span-2">
        <input
          className="soft-input"
          value={form.customRoomCode}
          onChange={(e) => {
            setForm({ ...form, customRoomCode: e.target.value });
          }}
          placeholder="mabar-malam-ini (opsional)"
          autoComplete="off"
          spellCheck={false}
        />
        <span className="mt-1 block text-xs text-muted-foreground">
          Opsional. Pakai huruf kecil, angka, dan tanda strip. Contoh: mabar-malam-ini.
        </span>
        <span className="mt-1 block text-xs">
          {form.customRoomCode.trim() === "" ? (
            <span className="text-muted-foreground">
              Kosongkan untuk pakai link random otomatis.
            </span>
          ) : slugError ? (
            <span className="text-destructive">{slugError}</span>
          ) : (
            <span className="text-muted-foreground">
              Preview:{" "}
              <span className="text-foreground">
                {previewBase}
                {normalizedSlug}
              </span>
            </span>
          )}
        </span>
      </SettingField>
      <SettingField label="Closed Message" className="md:col-span-2">
        <textarea
          className="soft-input min-h-[72px]"
          value={form.closedMessage}
          onChange={(e) => setForm({ ...form, closedMessage: e.target.value })}
        />
      </SettingField>
      <div className="md:col-span-2">
        <TeamJoinToggleField
          id="create-team-join-enabled"
          checked={form.teamJoinEnabled}
          onCheckedChange={(next) => setForm({ ...form, teamJoinEnabled: next })}
          disabled={saving}
        />
      </div>
      <div className="md:col-span-2 flex justify-end gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
        >
          Batal
        </button>
        <button
          type="button"
          onClick={submit}
          disabled={saving}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
        >
          {saving ? "Membuat..." : "Buat Room"}
        </button>
      </div>
    </div>
  );
}

// ============================================================================
// Room status card (mirrors old RegistrationStatusCard)
// ============================================================================

export function RoomStatusCard({
  room,
  state,
  validCount,
}: {
  room: Room;
  state: EffectiveStatus | null;
  validCount: number;
}) {
  const isOpen = state?.effectiveStatus === "Open";
  const reasonLabel: Record<string, string> = {
    open: "Pendaftaran terbuka.",
    manual_closed: "Ditutup manual oleh admin.",
    archived: "Room sudah di-archive.",
    quota_full: "Slot mabar sudah penuh.",
    deadline_passed: "Sudah lewat deadline pendaftaran.",
    match_started: "Jam main sudah dimulai.",
  };

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="text-xs uppercase tracking-wide text-muted-foreground">
            Status Pendaftaran
          </div>
          <div className="mt-1 text-lg font-semibold">
            <span className={isOpen ? "text-foreground" : "text-destructive"}>
              {isOpen ? "Open" : "Closed"}
            </span>
          </div>
          {state && (
            <div className="mt-1 text-xs text-muted-foreground">
              {reasonLabel[state.reason] ?? "—"}
            </div>
          )}
        </div>
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 text-sm md:grid-cols-4">
        <StatusItem label="Kuota" value={`${validCount} / ${room.maxPlayers} player`} />
        <StatusItem
          label="Deadline"
          value={
            room.registrationDeadlineAt
              ? formatRoomSchedule(room.registrationDeadlineAt, room.timezoneLabel)
              : `${room.registrationDeadline} WIB`
          }
        />
        <StatusItem
          label="Jam Main"
          value={
            room.matchAt
              ? formatRoomSchedule(room.matchAt, room.timezoneLabel)
              : `${room.matchTime} WIB`
          }
        />
        <StatusItem label="Zona Waktu" value={room.timezoneLabel ?? "WIB"} />
      </div>
      {!room.matchAt && (
        <p className="mt-3 text-xs text-muted-foreground">
          Room lama belum memakai jadwal real-time. Update jadwal room agar status lebih akurat.
        </p>
      )}
    </section>
  );
}

// ============================================================================
// Room edit panel (replaces SettingsSection)
// ============================================================================

export function RoomEditSection({
  room,
  roomState,
  onSaved,
  teamRegistrationCount = 0,
}: {
  room: Room;
  roomState: EffectiveStatus | null;
  onSaved: () => void;
  /** Number of existing team/party registrations, for the OFF warning. */
  teamRegistrationCount?: number;
}) {
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState(room);
  // Mirror the room's matchAt / registrationDeadlineAt as datetime-local
  // strings for editing.
  const [tzLabel, setTzLabel] = useState<TzLabel>((room.timezoneLabel as TzLabel) ?? "WIB");
  const [matchAtLocal, setMatchAtLocal] = useState(isoToLocalDatetime(room.matchAt));
  const [deadlineAtLocal, setDeadlineAtLocal] = useState(
    isoToLocalDatetime(room.registrationDeadlineAt),
  );
  const [saving, setSaving] = useState(false);
  // OFF-with-existing-teams confirmation gate. While pending, the save is
  // held back until the admin picks Batal or Matikan Join Team.
  const [confirmOff, setConfirmOff] = useState(false);
  // Toggle value normalized to the server-effective setting at mount.
  // Kept separate from `form` so the stale `teamJoinEnabledEffective`
  // field never masks a fresh toggle choice.
  const [teamJoinEnabled, setTeamJoinEnabled] = useState<boolean>(() =>
    effectiveTeamJoinEnabled(room),
  );

  // NOTE: We intentionally do NOT auto-resync the form from the
  // `room` prop on every reference change. Reactive useQuery in
  // the parent will replace the room reference whenever ANY field
  // changes (even fields the user is currently editing), which
  // would otherwise wipe in-progress edits ("muncul terus kereset
  // lagi" bug). The form initializes from props on mount and stays
  // local-only until save. Parent uses `key={room.id}` to remount
  // this component when the user switches rooms.
  // The `setForm(room)` call below is preserved for room.id changes
  // ONLY (mount path), but as a defense-in-depth no-op after mount.
  useEffect(() => {
    setForm(room);
    setTzLabel((room.timezoneLabel as TzLabel) ?? "WIB");
    setMatchAtLocal(isoToLocalDatetime(room.matchAt));
    setDeadlineAtLocal(isoToLocalDatetime(room.registrationDeadlineAt));
    setTeamJoinEnabled(effectiveTeamJoinEnabled(room));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [room.id]);

  async function save() {
    if (!form.title.trim()) {
      toast.error("Title wajib diisi.");
      return;
    }
    if (form.maxPlayers < 5) {
      toast.error("Max players minimal 5.");
      return;
    }
    if (!form.closedMessage.trim()) {
      toast.error("Closed message tidak boleh kosong.");
      return;
    }
    if (matchAtLocal && deadlineAtLocal) {
      const m = new Date(localDatetimeToIso(matchAtLocal, tzLabel)).getTime();
      const d = new Date(localDatetimeToIso(deadlineAtLocal, tzLabel)).getTime();
      if (d >= m) {
        toast.error("Deadline harus sebelum jadwal mabar.");
        return;
      }
    }
    // Warning gate: turning team join OFF on a room that already has team
    // registrations needs explicit confirmation. Not a blocker — existing
    // teams stay intact, only NEW team registration is prevented.
    const wasEnabled = effectiveTeamJoinEnabled(room);
    if (wasEnabled && !teamJoinEnabled && teamRegistrationCount > 0) {
      setConfirmOff(true);
      return;
    }
    setSaving(true);
    try {
      await updateRoom(room.id, {
        title: form.title.trim(),
        maxPlayers: form.maxPlayers,
        closedMessage: form.closedMessage,
        timezoneLabel: tzLabel,
        matchAt: matchAtLocal ? localDatetimeToIso(matchAtLocal, tzLabel) : undefined,
        registrationDeadlineAt: deadlineAtLocal
          ? localDatetimeToIso(deadlineAtLocal, tzLabel)
          : undefined,
        teamJoinEnabled,
        // Keep legacy text fields in sync.
        matchTime: matchAtLocal ? localTimeOnly(matchAtLocal) : form.matchTime,
        registrationDeadline: deadlineAtLocal
          ? localTimeOnly(deadlineAtLocal)
          : form.registrationDeadline,
      });
      toast.success("Pengaturan room disimpan.");
      onSaved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal simpan settings."));
      // Recoverable error: restore the toggle to the server-owned value so
      // the UI never diverges from the room's persisted setting.
      setTeamJoinEnabled(effectiveTeamJoinEnabled(room));
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-6 soft-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Pengaturan Pendaftaran</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            Atur settings room ini. Status (Open/Closed/Archived) diatur via tombol di atas.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setOpen((o) => !o)}
          className="rounded-md border border-border bg-card px-3 py-1.5 text-xs font-medium hover:bg-secondary"
        >
          {open ? "Tutup" : "Edit"}
        </button>
      </div>

      {roomState?.reason && roomState.reason !== "open" && (
        <p className="mt-2 text-xs text-muted-foreground">
          Status efektif:{" "}
          <span className="text-destructive">{roomState.reason.replace("_", " ")}</span>
        </p>
      )}

      {open && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <SettingField label="Room Title">
            <input
              className="soft-input"
              value={form.title}
              onChange={(e) => setForm({ ...form, title: e.target.value })}
            />
          </SettingField>
          <SettingField label="Zona Waktu">
            <SoftSelect value={tzLabel} onValueChange={(v) => setTzLabel(v as TzLabel)}>
              <SoftSelectItem value="WIB">WIB (Jakarta, +07:00)</SoftSelectItem>
              <SoftSelectItem value="WITA">WITA (Makassar, +08:00)</SoftSelectItem>
              <SoftSelectItem value="WIT">WIT (Jayapura, +09:00)</SoftSelectItem>
            </SoftSelect>
          </SettingField>
          <SettingField label="Jadwal Mabar">
            <input
              type="datetime-local"
              className="soft-input"
              value={matchAtLocal}
              onChange={(e) => setMatchAtLocal(e.target.value)}
            />
          </SettingField>
          <SettingField label="Deadline Pendaftaran">
            <input
              type="datetime-local"
              className="soft-input"
              value={deadlineAtLocal}
              onChange={(e) => setDeadlineAtLocal(e.target.value)}
            />
          </SettingField>
          <SettingField label="Max Players">
            <input
              type="number"
              min={5}
              className="soft-input"
              value={form.maxPlayers}
              onChange={(e) => setForm({ ...form, maxPlayers: Number(e.target.value) || 0 })}
            />
          </SettingField>
          <SettingField label="OG Image (Share Preview)" className="md:col-span-2">
            <RoomOgImageField room={room} />
          </SettingField>
          <SettingField label="Foto Juara (Champion)" className="md:col-span-2">
            <RoomWinnerPhotoField room={room} />
          </SettingField>
          <SettingField label="Closed Message" className="md:col-span-2">
            <textarea
              className="soft-input min-h-[72px]"
              value={form.closedMessage}
              onChange={(e) => setForm({ ...form, closedMessage: e.target.value })}
            />
          </SettingField>
          <div className="md:col-span-2">
            <TeamJoinToggleField
              id="edit-team-join-enabled"
              checked={teamJoinEnabled}
              onCheckedChange={setTeamJoinEnabled}
              disabled={saving}
            />
          </div>
          <div className="md:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(room);
                setTeamJoinEnabled(effectiveTeamJoinEnabled(room));
                setOpen(false);
              }}
              className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
            >
              Batal
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              {saving ? "Menyimpan..." : "Save Settings"}
            </button>
          </div>
        </div>
      )}

      {confirmOff && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
            <h3 className="text-lg font-semibold">Matikan Join Team?</h3>
            <p className="mt-3 text-sm text-muted-foreground">
              Room ini sudah memiliki {teamRegistrationCount} pendaftaran team. Menonaktifkan
              pilihan ini tidak akan menghapus team yang sudah terdaftar, tetapi akan mencegah
              pendaftaran team baru.
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmOff(false)}
                disabled={saving}
                className="rounded-lg border border-border bg-card px-4 py-2 text-sm disabled:opacity-50"
              >
                Batal
              </button>
              <button
                type="button"
                onClick={async () => {
                  setConfirmOff(false);
                  await save();
                }}
                disabled={saving}
                className="rounded-lg bg-destructive px-4 py-2 text-sm font-semibold text-destructive-foreground hover:bg-destructive/90 disabled:opacity-50"
              >
                Matikan Join Team
              </button>
            </div>
          </div>
        </div>
      )}
    </section>
  );
}

// ============================================================================
// Preserved helpers (verbatim from previous admin.tsx)
// ============================================================================

function RoomWinnerPhotoField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setPhoto = useAdminMutation(anyApi.rooms.setRoomWinnerPhoto);
  const clearPhoto = useAdminMutation(anyApi.rooms.clearRoomWinnerPhoto);
  const [busy, setBusy] = useState<string | null>(null);

  async function upload(slot: "landscape" | "portrait", file: File) {
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      return;
    }
    if (file.size > 1024 * 1024 * 5) {
      toast.error("Ukuran foto maks 5 MB.");
      return;
    }
    setBusy(slot);
    try {
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!res.ok) throw new Error(`Upload gagal (HTTP ${res.status}).`);
      const json = (await res.json()) as { storageId: string };
      await setPhoto({ roomCode: room.roomCode, slot, storageId: json.storageId });
      toast.success(`Foto juara (${slot}) diupdate.`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload foto."));
    } finally {
      setBusy(null);
    }
  }

  async function clear(slot: "landscape" | "portrait") {
    if (!confirm(`Hapus foto juara (${slot})?`)) return;
    try {
      await clearPhoto({ roomCode: room.roomCode, slot });
      toast.success("Foto dihapus.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus foto."));
    }
  }

  const slots = [
    {
      key: "landscape" as const,
      label: "Landscape (desktop)",
      url: room.winnerPhotoLandscapeUrl,
      box: "h-20 w-36",
    },
    {
      key: "portrait" as const,
      label: "Portrait (mobile)",
      url: room.winnerPhotoPortraitUrl,
      box: "h-28 w-20",
    },
  ];

  return (
    <div className="space-y-3">
      <p className="text-xs leading-relaxed text-[var(--ink-secondary)]">
        Foto juara tampil di bagian <strong>Juara</strong> room (saat bracket Finished). Portrait
        otomatis dipakai di HP, landscape di desktop.
      </p>
      <div className="grid gap-3 sm:grid-cols-2">
        {slots.map((s) => (
          <div
            key={s.key}
            className="space-y-2 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3"
          >
            <p className="text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              {s.label}
            </p>
            {s.url ? (
              <img
                src={s.url}
                alt={s.label}
                className={`${s.box} rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover`}
              />
            ) : (
              <div
                className={`${s.box} flex items-center justify-center rounded-lg border border-dashed border-[var(--line)] text-[10px] text-[var(--ink-muted)]`}
              >
                Belum ada
              </div>
            )}
            <div className="flex flex-wrap items-center gap-2">
              <label
                className={
                  "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
                  (busy === s.key ? "pointer-events-none opacity-60" : "")
                }
              >
                <Upload className="h-3.5 w-3.5" />
                {s.url ? "Ganti" : "Upload"}
                <input
                  type="file"
                  accept="image/*"
                  disabled={busy === s.key}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    if (f) upload(s.key, f);
                    e.target.value = "";
                  }}
                  className="hidden"
                />
              </label>
              {s.url && (
                <button
                  type="button"
                  onClick={() => clear(s.key)}
                  className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  Hapus
                </button>
              )}
              {busy === s.key && (
                <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function RoomOgImageField({ room }: { room: Room }) {
  const generateUploadUrl = useAdminMutation(anyApi.rooms.generateRoomOgUploadUrl);
  const setOgImage = useAdminMutation(anyApi.rooms.setRoomOgImage);
  const clearOgImage = useAdminMutation(anyApi.rooms.clearRoomOgImage);
  const [uploading, setUploading] = useState(false);
  // Two-phase status indicator so admin sees what the slow part is:
  // (1) compressing on the client (canvas redraw can take ~500 ms
  // for big PNGs), then (2) uploading the compressed JPEG to Convex.
  const [compressing, setCompressing] = useState(false);
  // Filename of the most recent upload IN THIS SESSION. Lost on
  // page reload because Convex storage doesn't preserve original
  // filenames — we fall back to a generic label after refresh.
  const [recentFilename, setRecentFilename] = useState<string | null>(null);

  async function onFileSelected(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith("image/")) {
      toast.error("File harus berupa gambar.");
      e.target.value = "";
      return;
    }
    // 10 MB hard cap on the RAW input. The compressor downsizes any
    // image to a 1200×630 JPEG ~250-300 KB before sending to Convex,
    // but we still bound the source so the canvas doesn't OOM the
    // browser tab on a phone-camera RAW.
    if (file.size > 1024 * 1024 * 10) {
      toast.error("Ukuran source max 10 MB. Compress dulu di luar.");
      e.target.value = "";
      return;
    }
    setCompressing(true);
    let blob: Blob;
    try {
      // Auto-compress to the canonical OG size + JPEG quality so the
      // resulting URL serves <300KB to WhatsApp / Discord crawlers.
      // See `compress-image.ts` for the cover-fit math + quality
      // rationale.
      blob = await compressImageToOgSize(file);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal kompres gambar."));
      e.target.value = "";
      setCompressing(false);
      return;
    }
    setCompressing(false);
    setUploading(true);
    try {
      // 3-step Convex storage upload: generate one-shot URL, POST
      // the bytes directly, then patch the room with the returned
      // storageId. Convex docs: https://docs.convex.dev/file-storage/upload-files
      const uploadUrl = (await generateUploadUrl({})) as string;
      const res = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": "image/jpeg" },
        body: blob,
      });
      if (!res.ok) {
        throw new Error(`Upload gagal (HTTP ${res.status}).`);
      }
      const json = (await res.json()) as { storageId: string };
      await setOgImage({
        roomCode: room.roomCode,
        storageId: json.storageId,
      });
      setRecentFilename(file.name);
      const kb = Math.round(blob.size / 1024);
      toast.success(`OG image diupdate: ${file.name} (${kb} KB).`);
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal upload OG image."));
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function onClear() {
    if (!confirm("Hapus OG image custom untuk room ini?")) return;
    try {
      await clearOgImage({ roomCode: room.roomCode });
      setRecentFilename(null);
      toast.success("OG image dihapus. Room akan pakai preview default.");
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus OG image."));
    }
  }

  const hasImage = !!room.ogImageUrl;
  // Truncate long filenames so the button doesn't blow up the form.
  // Visible in tooltip via title attribute; full name still reachable.
  const shortenName = (name: string) => (name.length > 28 ? name.slice(0, 25) + "…" : name);

  return (
    <div className="space-y-3">
      {hasImage ? (
        <div className="flex items-start gap-3 rounded-[12px] border border-[var(--line)] bg-[var(--surface-frame)] p-3">
          <img
            src={room.ogImageUrl ?? undefined}
            alt="OG preview"
            className="h-20 w-36 shrink-0 rounded-lg border border-[var(--line)] bg-[var(--surface)] object-cover"
          />
          <div className="flex-1 space-y-1.5 min-w-0">
            <p className="text-xs font-semibold text-[var(--ink)] truncate">
              {recentFilename ?? "Image custom aktif"}
            </p>
            <p className="text-[11px] leading-relaxed text-[var(--ink-secondary)]">
              WhatsApp / Discord cache preview ~7 hari — share link dengan{" "}
              <code className="rounded bg-[var(--surface)] px-1 py-0.5 text-[10px]">?v=N</code> baru
              untuk force refresh.
            </p>
          </div>
        </div>
      ) : (
        <p className="rounded-[12px] border border-dashed border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-muted)]">
          Belum ada OG image custom untuk room ini. Upload PNG/JPG biar share preview di WhatsApp /
          Discord nyesuain banner room.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <label
          title={recentFilename ?? undefined}
          className={
            "soft-button-secondary inline-flex cursor-pointer items-center gap-1.5 text-xs " +
            (uploading || compressing ? "pointer-events-none opacity-60" : "")
          }
        >
          <Upload className="h-3.5 w-3.5" />
          {hasImage
            ? recentFilename
              ? `Ganti: ${shortenName(recentFilename)}`
              : "Ganti Image"
            : "Upload OG Image"}
          <input
            type="file"
            accept="image/*"
            disabled={uploading || compressing}
            onChange={onFileSelected}
            className="hidden"
          />
        </label>
        {hasImage && (
          <button
            type="button"
            onClick={onClear}
            disabled={uploading || compressing}
            className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
            title="Hapus OG image custom (kembalikan ke preview default)"
          >
            <X className="h-3.5 w-3.5" />
            Cancel
          </button>
        )}
        {compressing && <span className="text-xs text-[var(--ink-muted)]">Mengompres…</span>}
        {uploading && <span className="text-xs text-[var(--ink-muted)]">Mengupload…</span>}
      </div>

      <p className="text-[11px] leading-relaxed text-[var(--ink-muted)]">
        Drop gambar apapun (PNG / JPG, max 10 MB). Auto-compress ke <strong>1200×630px</strong> JPG
        biar WhatsApp render preview-nya. Title &amp; description otomatis nyesuain dari{" "}
        <code className="rounded bg-[var(--surface-frame)] px-1 py-0.5">room.title</code>.
      </p>
    </div>
  );
}

function StatusItem({
  label,
  value,
  tone,
}: {
  label: string;
  value: string;
  tone?: "destructive";
}) {
  return (
    <div>
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className={`mt-0.5 font-medium ${tone === "destructive" ? "text-destructive" : ""}`}>
        {value}
      </div>
    </div>
  );
}

function SettingField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: ReactNode;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}
