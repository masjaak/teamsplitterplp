import { useEffect, useState } from "react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { effectiveTeamJoinEnabled, updateRoom } from "@/lib/rooms";
import type { Room } from "@/lib/rooms";
import type { EffectiveStatus, TzLabel } from "@/lib/roomTime";
import { isoToLocalDatetime, localDatetimeToIso, localTimeOnly } from "../model/room-form-utils";
import { SettingField, TeamJoinToggleField } from "./RoomFormFields";
import { RoomOgImageField, RoomWinnerPhotoField } from "./RoomMediaFields";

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
