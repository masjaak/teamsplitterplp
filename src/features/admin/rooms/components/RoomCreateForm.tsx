import { useState } from "react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { createRoom } from "@/lib/rooms";
import { normalizeRoomSlug, validateRoomSlug } from "@/lib/room-slug";
import { nextDefaultSchedule, type TzLabel } from "@/lib/roomTime";
import { isoToLocalDatetime, localDatetimeToIso, localTimeOnly } from "../model/room-form-utils";
import { SettingField, TeamJoinToggleField } from "./RoomFormFields";

const DEFAULT_CLOSED_MESSAGE =
  "Form mabar sudah ditutup. Tunggu admin share hasil split team di grup WhatsApp.";

export function RoomCreateForm({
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
