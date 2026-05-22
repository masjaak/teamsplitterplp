import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import {
  fetchPlayers,
  updatePlayer,
  deletePlayer,
  ROLES,
  RANKS,
  STATUSES,
  type Player,
  type Role,
  type Rank,
  type Status,
} from "@/lib/players";
import {
  splitTeams,
  formatWhatsApp,
  exportCsv,
  type SplitResult,
} from "@/lib/team-splitter";
import {
  fetchMabarSettings,
  updateMabarSettings,
  FORM_STATUSES,
  type MabarSettings,
  type FormStatus,
} from "@/lib/mabar-settings";

const PIN = "paklogin21";
const STORAGE_KEY = "pakLoginAdminUnlocked";

export const Route = createFileRoute("/admin")({
  head: () => ({
    meta: [
      { title: "Admin — Pak Login Pak Team Splitter" },
      { name: "description", content: "Dashboard admin untuk split team mabar." },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: AdminRoute,
});

function AdminRoute() {
  const [unlocked, setUnlocked] = useState(false);
  useEffect(() => {
    if (typeof window !== "undefined" && sessionStorage.getItem(STORAGE_KEY) === "1") {
      setUnlocked(true);
    }
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <Dashboard />;
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [pin, setPin] = useState("");
  const [error, setError] = useState("");
  function submit(e: React.FormEvent) {
    e.preventDefault();
    if (pin === PIN) {
      sessionStorage.setItem(STORAGE_KEY, "1");
      onUnlock();
    } else {
      setError("PIN salah. Coba lagi.");
    }
  }
  return (
    <main className="min-h-screen px-4 py-16">
      <form onSubmit={submit} className="mx-auto w-full max-w-sm rounded-xl border border-border bg-card p-6">
        <h1 className="text-xl font-semibold">Admin Dashboard</h1>
        <p className="mt-1 text-sm text-muted-foreground">Masukkan PIN untuk masuk.</p>
        <input
          type="password"
          value={pin}
          onChange={(e) => {
            setPin(e.target.value);
            setError("");
          }}
          className="mt-4 w-full rounded-lg border border-border bg-card px-3 py-2.5 text-sm outline-none focus:border-primary"
          placeholder="PIN"
          autoFocus
        />
        {error && <p className="mt-2 text-xs text-destructive">{error}</p>}
        <button
          type="submit"
          className="mt-4 w-full rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground hover:opacity-90"
        >
          Masuk Dashboard
        </button>
      </form>
    </main>
  );
}

type FilterTab = "all" | Status | "Invalid";

function Dashboard() {
  const [players, setPlayers] = useState<Player[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState<FilterTab>("all");
  const [result, setResult] = useState<SplitResult | null>(null);
  const [editing, setEditing] = useState<Player | null>(null);
  const [settings, setSettings] = useState<MabarSettings | null>(null);

  async function reload() {
    setLoading(true);
    try {
      const [pl, st] = await Promise.all([fetchPlayers(), fetchMabarSettings()]);
      setPlayers(pl);
      setSettings(st);
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal ambil data.");
    } finally {
      setLoading(false);
    }
  }
  useEffect(() => {
    reload();
  }, []);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return players.filter((p) => {
      if (filter === "Invalid" && p.is_valid) return false;
      if (filter !== "all" && filter !== "Invalid" && (p.status !== filter || !p.is_valid)) return false;
      if (q && !p.name.toLowerCase().includes(q) && !p.nickname.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [players, search, filter]);

  const stats = useMemo(() => {
    const valid = players.filter((p) => p.is_valid);
    const ready = valid.filter((p) => p.status === "Ready").length;
    const tentative = valid.filter((p) => p.status === "Tentative").length;
    const cadangan = valid.filter((p) => p.status === "Cadangan").length;
    const eligible = valid.filter((p) => p.status !== "Cadangan").length;
    const complete = Math.floor(eligible / 5);
    const waiting = eligible - complete * 5;
    return {
      total: players.length,
      valid: valid.length,
      ready,
      tentative,
      cadangan,
      complete,
      waiting,
    };
  }, [players]);

  async function handleSplit(reshuffle = false) {
    const eligible = players.filter((p) => p.is_valid);
    if (eligible.filter((p) => p.status !== "Cadangan").length < 5) {
      toast.error("Minimal butuh 5 player valid untuk split team.");
      return;
    }
    setResult(splitTeams(eligible, reshuffle));
  }

  function handleReset() {
    setResult(null);
  }

  async function handleCopyWA() {
    if (!result) return;
    try {
      await navigator.clipboard.writeText(
        formatWhatsApp(result, {
          title: settings?.session_title,
          mabarTime: settings?.mabar_time,
        }),
      );
      toast.success("Format WhatsApp berhasil dicopy.");
    } catch {
      toast.error("Gagal copy ke clipboard.");
    }
  }

  function handleExportCsv() {
    const csv = exportCsv(players);
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `pak-login-players-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  async function toggleValid(p: Player) {
    try {
      await updatePlayer(p.id, { is_valid: !p.is_valid });
      reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal update.");
    }
  }

  async function removePlayer(p: Player) {
    if (!confirm(`Hapus ${p.name} (${p.nickname})?`)) return;
    try {
      await deletePlayer(p.id);
      reload();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal hapus.");
    }
  }

  return (
    <main className="min-h-screen px-4 py-8 md:px-8">
      <div className="mx-auto max-w-6xl">
        <header className="mb-6">
          <h1 className="text-2xl font-semibold tracking-tight md:text-3xl">Admin Split Team</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Kurasi player, validasi data, lalu split team untuk mabar jam 21.00 WIB.
          </p>
        </header>

        {/* Mabar Settings */}
        <SettingsSection
          settings={settings}
          onSaved={(s) => setSettings(s)}
        />

        {/* Stats */}
        <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
          <Stat label="Total Submit" value={stats.total} />
          <Stat label="Valid" value={stats.valid} />
          <Stat label="Ready" value={stats.ready} />
          <Stat label="Tentative" value={stats.tentative} />
          <Stat label="Cadangan" value={stats.cadangan} />
          <Stat label="Tim Lengkap" value={stats.complete} />
          <Stat label="Waiting List" value={stats.waiting} />
        </section>

        {/* Actions */}
        <section className="mb-6 flex flex-wrap gap-2">
          <button onClick={() => handleSplit(false)} className="btn-primary">Split Team</button>
          <button onClick={() => handleSplit(true)} className="btn-secondary" disabled={!result}>Acak Ulang</button>
          <button onClick={handleReset} className="btn-secondary" disabled={!result}>Reset Teams</button>
          <button onClick={handleCopyWA} className="btn-secondary" disabled={!result}>Copy ke WhatsApp</button>
          <button onClick={handleExportCsv} className="btn-secondary">Export Player List</button>
        </section>

        {/* Team result */}
        <section className="mb-8">
          <h2 className="mb-3 text-lg font-semibold">Hasil Split Team</h2>
          {!result ? (
            <EmptyCard>Belum ada team yang digenerate. Klik Split Team setelah data player siap.</EmptyCard>
          ) : (
            <>
              <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
                {result.teams.map((team) => (
                  <div key={team.index} className="rounded-xl border border-border bg-card p-4">
                    <div className="mb-2 flex items-baseline justify-between">
                      <h3 className="text-base font-semibold">Team {team.index}</h3>
                      <span className="text-xs text-muted-foreground">{team.note}</span>
                    </div>
                    <ul className="space-y-1.5 text-sm">
                      {team.slots.map((slot, i) => (
                        <li key={i} className="flex justify-between gap-2">
                          <span className="font-medium text-muted-foreground">{slot.role}</span>
                          <span className="truncate text-right">
                            {slot.player ? (
                              <>
                                {slot.player.name} <span className="text-muted-foreground">/ {slot.player.nickname}</span>{" "}
                                <span className="text-xs text-muted-foreground">· {slot.player.rank}</span>
                              </>
                            ) : (
                              <span className="text-muted-foreground">—</span>
                            )}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                ))}
              </div>

              <div className="mt-6">
                <h3 className="mb-2 text-base font-semibold">Waiting List</h3>
                {result.waitingList.length === 0 ? (
                  <EmptyCard>Belum ada waiting list.</EmptyCard>
                ) : (
                  <div className="rounded-xl border border-border bg-card p-4">
                    <p className="mb-3 text-xs text-muted-foreground">
                      Butuh beberapa player lagi untuk bikin tim baru.
                    </p>
                    <ul className="space-y-1.5 text-sm">
                      {result.waitingList.map((p, i) => (
                        <li key={p.id} className="flex justify-between gap-2">
                          <span>
                            {i + 1}. {p.name} <span className="text-muted-foreground">/ {p.nickname}</span>
                          </span>
                          <span className="text-xs text-muted-foreground">
                            {p.main_role} · {p.status} · {p.rank}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </div>
            </>
          )}
        </section>

        {/* Player management */}
        <section>
          <h2 className="mb-3 text-lg font-semibold">Daftar Player</h2>
          <div className="mb-3 flex flex-col gap-2 md:flex-row md:items-center md:justify-between">
            <input
              type="search"
              placeholder="Cari nama atau nickname..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full rounded-lg border border-border bg-card px-3 py-2 text-sm outline-none focus:border-primary md:max-w-xs"
            />
            <div className="flex flex-wrap gap-1.5">
              {(["all", "Ready", "Tentative", "Cadangan", "Invalid"] as FilterTab[]).map((tab) => (
                <button
                  key={tab}
                  onClick={() => setFilter(tab)}
                  className={`rounded-md border px-3 py-1.5 text-xs font-medium transition ${
                    filter === tab
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border bg-card text-foreground hover:bg-secondary"
                  }`}
                >
                  {tab === "all" ? "Semua" : tab}
                </button>
              ))}
            </div>
          </div>

          {loading ? (
            <EmptyCard>Memuat data...</EmptyCard>
          ) : filtered.length === 0 ? (
            <EmptyCard>
              {players.length === 0 ? "Belum ada player yang masuk list." : "Player tidak ditemukan."}
            </EmptyCard>
          ) : (
            <PlayerList
              players={filtered}
              onEdit={setEditing}
              onToggleValid={toggleValid}
              onDelete={removePlayer}
            />
          )}
        </section>
      </div>

      {editing && (
        <EditDialog
          player={editing}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            reload();
          }}
        />
      )}

      <style>{`
        .btn-primary {
          background: var(--color-primary);
          color: var(--color-primary-foreground);
          border-radius: 8px;
          padding: 10px 16px;
          font-size: 14px;
          font-weight: 600;
        }
        .btn-primary:hover { opacity: 0.9; }
        .btn-primary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-secondary {
          background: var(--color-card);
          color: var(--color-foreground);
          border: 1px solid var(--color-border);
          border-radius: 8px;
          padding: 10px 16px;
          font-size: 14px;
          font-weight: 500;
        }
        .btn-secondary:hover { background: var(--color-secondary); }
        .btn-secondary:disabled { opacity: 0.5; cursor: not-allowed; }
        .btn-danger {
          background: var(--color-destructive);
          color: var(--color-destructive-foreground);
          border-radius: 8px;
          padding: 8px 12px;
          font-size: 13px;
          font-weight: 500;
        }
      `}</style>
    </main>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border border-border bg-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}

function EmptyCard({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-dashed border-border bg-card p-6 text-center text-sm text-muted-foreground">
      {children}
    </div>
  );
}

function PlayerList({
  players,
  onEdit,
  onToggleValid,
  onDelete,
}: {
  players: Player[];
  onEdit: (p: Player) => void;
  onToggleValid: (p: Player) => void;
  onDelete: (p: Player) => void;
}) {
  return (
    <>
      {/* Desktop table */}
      <div className="hidden overflow-hidden rounded-xl border border-border bg-card md:block">
        <table className="w-full text-sm">
          <thead className="bg-secondary text-left text-xs uppercase tracking-wide text-muted-foreground">
            <tr>
              <th className="px-3 py-2.5">Nama</th>
              <th className="px-3 py-2.5">Nickname</th>
              <th className="px-3 py-2.5">Main</th>
              <th className="px-3 py-2.5">Secondary</th>
              <th className="px-3 py-2.5">Rank</th>
              <th className="px-3 py-2.5">Status</th>
              <th className="px-3 py-2.5">Valid</th>
              <th className="px-3 py-2.5 text-right">Aksi</th>
            </tr>
          </thead>
          <tbody>
            {players.map((p) => (
              <tr key={p.id} className="border-t border-border">
                <td className="px-3 py-2.5">{p.name}</td>
                <td className="px-3 py-2.5">{p.nickname}</td>
                <td className="px-3 py-2.5">{p.main_role}</td>
                <td className="px-3 py-2.5 text-muted-foreground">{p.secondary_role ?? "—"}</td>
                <td className="px-3 py-2.5">{p.rank}</td>
                <td className="px-3 py-2.5">{p.status}</td>
                <td className="px-3 py-2.5">
                  <span className={p.is_valid ? "text-foreground" : "text-destructive"}>
                    {p.is_valid ? "Valid" : "Invalid"}
                  </span>
                </td>
                <td className="px-3 py-2.5 text-right">
                  <div className="inline-flex gap-1.5">
                    <button onClick={() => onEdit(p)} className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary">Edit</button>
                    <button onClick={() => onToggleValid(p)} className="rounded-md border border-border bg-card px-2.5 py-1 text-xs hover:bg-secondary">
                      {p.is_valid ? "Mark Invalid" : "Mark Valid"}
                    </button>
                    <button onClick={() => onDelete(p)} className="btn-danger">Hapus</button>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Mobile cards */}
      <div className="grid gap-3 md:hidden">
        {players.map((p) => (
          <div key={p.id} className="rounded-xl border border-border bg-card p-4">
            <div className="flex items-start justify-between gap-2">
              <div>
                <div className="font-semibold">{p.name}</div>
                <div className="text-xs text-muted-foreground">{p.nickname}</div>
              </div>
              <span className={`text-xs ${p.is_valid ? "text-muted-foreground" : "text-destructive"}`}>
                {p.is_valid ? p.status : "Invalid"}
              </span>
            </div>
            <div className="mt-2 text-xs text-muted-foreground">
              {p.main_role}
              {p.secondary_role ? ` / ${p.secondary_role}` : ""} · {p.rank}
            </div>
            <div className="mt-3 flex flex-wrap gap-1.5">
              <button onClick={() => onEdit(p)} className="rounded-md border border-border bg-card px-2.5 py-1 text-xs">Edit</button>
              <button onClick={() => onToggleValid(p)} className="rounded-md border border-border bg-card px-2.5 py-1 text-xs">
                {p.is_valid ? "Mark Invalid" : "Mark Valid"}
              </button>
              <button onClick={() => onDelete(p)} className="btn-danger">Hapus</button>
            </div>
          </div>
        ))}
      </div>
    </>
  );
}

function EditDialog({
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
      });
      toast.success("Data player diupdate.");
      onSaved();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal update.");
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
            <input className="dialog-input" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
          </DialogField>
          <DialogField label="Nickname ML">
            <input className="dialog-input" value={form.nickname} onChange={(e) => setForm({ ...form, nickname: e.target.value })} />
          </DialogField>
          <DialogField label="Main Role">
            <select className="dialog-input" value={form.main_role} onChange={(e) => setForm({ ...form, main_role: e.target.value as Role })}>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </DialogField>
          <DialogField label="Secondary Role">
            <select className="dialog-input" value={form.secondary_role} onChange={(e) => setForm({ ...form, secondary_role: e.target.value as Role | "" })}>
              <option value="">—</option>
              {ROLES.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </DialogField>
          <DialogField label="Rank">
            <select className="dialog-input" value={form.rank} onChange={(e) => setForm({ ...form, rank: e.target.value as Rank })}>
              {RANKS.map((r) => <option key={r} value={r}>{r}</option>)}
            </select>
          </DialogField>
          <DialogField label="Status">
            <select className="dialog-input" value={form.status} onChange={(e) => setForm({ ...form, status: e.target.value as Status })}>
              {STATUSES.map((s) => <option key={s} value={s}>{s}</option>)}
            </select>
          </DialogField>
        </div>
        <div className="mt-5 flex justify-end gap-2">
          <button onClick={onClose} className="rounded-lg border border-border bg-card px-4 py-2 text-sm">Batal</button>
          <button onClick={save} disabled={saving} className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50">
            {saving ? "Menyimpan..." : "Simpan"}
          </button>
        </div>
      </div>
      <style>{`
        .dialog-input {
          width: 100%;
          border: 1px solid var(--color-border);
          background: var(--color-card);
          border-radius: 8px;
          padding: 8px 12px;
          font-size: 14px;
          outline: none;
        }
        .dialog-input:focus { border-color: var(--color-primary); }
      `}</style>
    </div>
  );
}

function DialogField({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

function SettingsSection({
  settings,
  onSaved,
}: {
  settings: MabarSettings | null;
  onSaved: (s: MabarSettings) => void;
}) {
  const [form, setForm] = useState<MabarSettings | null>(settings);
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    setForm(settings);
  }, [settings]);

  if (!form) {
    return (
      <section className="mb-6 rounded-xl border border-dashed border-border bg-card p-4 text-sm text-muted-foreground">
        Memuat mabar settings...
      </section>
    );
  }

  async function save() {
    if (!form) return;
    if (!form.session_title.trim() || !form.mabar_time.trim() || !form.registration_deadline.trim()) {
      toast.error("Judul, mabar time, dan deadline wajib diisi.");
      return;
    }
    if (form.max_players < 5) {
      toast.error("Max players minimal 5.");
      return;
    }
    setSaving(true);
    try {
      await updateMabarSettings(form.id, {
        session_title: form.session_title.trim(),
        mabar_time: form.mabar_time.trim(),
        registration_deadline: form.registration_deadline.trim(),
        max_players: form.max_players,
        form_status: form.form_status,
        admin_note: form.admin_note,
      });
      onSaved(form);
      toast.success("Mabar settings disimpan.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Gagal simpan settings.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mb-6 rounded-xl border border-border bg-card p-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold">Mabar Settings</h2>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {form.session_title} · {form.mabar_time} · Form{" "}
            <span className={form.form_status === "Open" ? "text-foreground" : "text-destructive"}>
              {form.form_status}
            </span>{" "}
            · Max {form.max_players}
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

      {open && (
        <div className="mt-4 grid gap-3 md:grid-cols-2">
          <SettingField label="Session Title">
            <input
              className="settings-input"
              value={form.session_title}
              onChange={(e) => setForm({ ...form, session_title: e.target.value })}
            />
          </SettingField>
          <SettingField label="Mabar Time">
            <input
              className="settings-input"
              value={form.mabar_time}
              onChange={(e) => setForm({ ...form, mabar_time: e.target.value })}
              placeholder="21.00 WIB"
            />
          </SettingField>
          <SettingField label="Registration Deadline">
            <input
              className="settings-input"
              value={form.registration_deadline}
              onChange={(e) => setForm({ ...form, registration_deadline: e.target.value })}
              placeholder="20.50 WIB"
            />
          </SettingField>
          <SettingField label="Max Players">
            <input
              type="number"
              min={5}
              className="settings-input"
              value={form.max_players}
              onChange={(e) => setForm({ ...form, max_players: Number(e.target.value) || 0 })}
            />
          </SettingField>
          <SettingField label="Form Status">
            <select
              className="settings-input"
              value={form.form_status}
              onChange={(e) => setForm({ ...form, form_status: e.target.value as FormStatus })}
            >
              {FORM_STATUSES.map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </SettingField>
          <SettingField label="Admin Note" className="md:col-span-2">
            <textarea
              className="settings-input min-h-[72px]"
              value={form.admin_note}
              onChange={(e) => setForm({ ...form, admin_note: e.target.value })}
            />
          </SettingField>
          <div className="md:col-span-2 flex justify-end gap-2">
            <button
              type="button"
              onClick={() => {
                setForm(settings);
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
              {saving ? "Menyimpan..." : "Simpan Settings"}
            </button>
          </div>
        </div>
      )}

      <style>{`
        .settings-input {
          width: 100%;
          border: 1px solid var(--color-border);
          background: var(--color-card);
          color: var(--color-foreground);
          border-radius: 8px;
          padding: 8px 12px;
          font-size: 14px;
          outline: none;
        }
        .settings-input:focus { border-color: var(--color-primary); }
      `}</style>
    </section>
  );
}

function SettingField({
  label,
  className,
  children,
}: {
  label: string;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <label className={`block ${className ?? ""}`}>
      <span className="mb-1 block text-xs font-medium text-muted-foreground">{label}</span>
      {children}
    </label>
  );
}

