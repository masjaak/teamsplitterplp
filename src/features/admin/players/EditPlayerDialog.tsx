import { useState } from "react";
import { toast } from "sonner";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { extractErrorMessage } from "@/lib/errors";
import { MOODS, type Mood } from "@/lib/mood";
import {
  RANKS,
  ROLES,
  STATUSES,
  updatePlayer,
  type Player,
  type Rank,
  type Role,
  type Status,
} from "@/lib/players";
import { DialogField } from "./DialogField";

export function EditPlayerDialog({
  player,
  onClose,
  onSaved,
}: {
  player: Player;
  onClose: () => void;
  onSaved: () => void;
}) {
  const [form, setForm] = useState({
    name: player.name,
    nickname: player.nickname,
    main_role: player.main_role,
    secondary_role: player.secondary_role ?? "",
    rank: player.rank,
    status: player.status,
    mood: (player.mood ?? "") as Mood | "",
  });
  const [saving, setSaving] = useState(false);

  async function save() {
    if (!form.name.trim() || !form.nickname.trim()) {
      toast.error("Nama dan nickname wajib diisi.");
      return;
    }
    setSaving(true);
    try {
      await updatePlayer(player.id, {
        name: form.name.trim(),
        nickname: form.nickname.trim(),
        main_role: form.main_role as Role,
        secondary_role: (form.secondary_role || null) as Role | null,
        rank: form.rank as Rank,
        status: form.status as Status,
        mood: form.mood ? (form.mood as Mood) : "",
      });
      toast.success("Data player diupdate.");
      onSaved();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update."));
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4">
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold">Edit Player</h3>
        <div className="mt-4 space-y-3">
          <DialogField label="Nama">
            <input
              className="soft-input"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </DialogField>
          <DialogField label="Nickname ML">
            <input
              className="soft-input"
              value={form.nickname}
              onChange={(e) => setForm({ ...form, nickname: e.target.value })}
            />
          </DialogField>
          <DialogField label="Main Role">
            <SoftSelect
              value={form.main_role}
              onValueChange={(v) => setForm({ ...form, main_role: v as Role })}
            >
              {ROLES.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Secondary Role">
            {/* Radix Select forbids item value="", so we use a sentinel
                __none for the "no secondary role" option. */}
            <SoftSelect
              value={form.secondary_role || "__none"}
              onValueChange={(v) =>
                setForm({
                  ...form,
                  secondary_role: v === "__none" ? "" : (v as Role),
                })
              }
            >
              <SoftSelectItem value="__none">—</SoftSelectItem>
              {ROLES.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Rank">
            <SoftSelect
              value={form.rank}
              onValueChange={(v) => setForm({ ...form, rank: v as Rank })}
            >
              {RANKS.map((r) => (
                <SoftSelectItem key={r} value={r}>
                  {r}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Status">
            <SoftSelect
              value={form.status}
              onValueChange={(v) => setForm({ ...form, status: v as Status })}
            >
              {STATUSES.map((s) => (
                <SoftSelectItem key={s} value={s}>
                  {s}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
          <DialogField label="Mood (opsional)">
            <SoftSelect
              value={form.mood || undefined}
              onValueChange={(v) =>
                setForm({
                  ...form,
                  mood: (v === "__none__" ? "" : v) as Mood | "",
                })
              }
              placeholder="Tidak diisi"
            >
              <SoftSelectItem value="__none__">— Tidak diisi —</SoftSelectItem>
              {MOODS.map((m) => (
                <SoftSelectItem key={m} value={m}>
                  {m}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </DialogField>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button
            onClick={onClose}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
          >
            Batal
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
    </div>
  );
}
