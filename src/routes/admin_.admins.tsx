import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { ArrowLeft, Trash2, ShieldCheck, UserPlus } from "lucide-react";
import {
  getAdminToken,
  listAdmins,
  registerAdminAccount,
  removeAdmin,
} from "@/lib/admin-auth";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/admin_/admins")({
  head: () => ({ meta: [{ title: "Kelola Admin — Admin" }] }),
  component: AdminAccountsRoute,
});

type AdminRow = {
  _id: string;
  username: string;
  label: string;
  createdAt: number;
  lastLoginAt?: number;
};

function AdminAccountsRoute() {
  const [authed, setAuthed] = useState(false);
  useEffect(() => {
    setAuthed(getAdminToken() !== null);
  }, []);

  if (!authed) {
    return (
      <div className="page-shell">
        <div className="page-frame flex min-h-[60vh] flex-col items-center justify-center gap-3 text-center">
          <ShieldCheck className="h-8 w-8 text-[var(--ink-muted)]" />
          <p className="text-sm text-[var(--ink-secondary)]">
            Login dulu lewat dashboard admin buat kelola akun.
          </p>
          <Link to="/admin" className="soft-button-primary">
            Ke Admin Dashboard
          </Link>
        </div>
      </div>
    );
  }
  return <AdminAccounts />;
}

function AdminAccounts() {
  const [rows, setRows] = useState<AdminRow[] | null>(null);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [pin, setPin] = useState("");
  const [busy, setBusy] = useState(false);
  const slowLoading = useSlowLoading(rows === null);

  const reload = useCallback(() => {
    listAdmins()
      .then((r) => setRows(r as AdminRow[]))
      .catch(() => setRows([]));
  }, []);
  useEffect(() => reload(), [reload]);

  const register = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || password.length < 8 || !pin.trim()) {
      toast.error("Lengkapi username, password (min 8), dan PIN master.");
      return;
    }
    setBusy(true);
    try {
      await registerAdminAccount(pin, username, password, label);
      toast.success(`Admin "${username.trim().toLowerCase()}" dibuat.`);
      setUsername("");
      setPassword("");
      setLabel("");
      setPin("");
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal daftar admin."));
    } finally {
      setBusy(false);
    }
  };

  const remove = async (a: AdminRow) => {
    if (!confirm(`Hapus akun admin "${a.username}"?`)) return;
    try {
      await removeAdmin(a._id);
      toast.success("Akun admin dihapus.");
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal hapus admin."));
    }
  };

  return (
    <div className="page-shell">
      <div className="page-frame space-y-6 py-8">
        <Link
          to="/admin"
          className="inline-flex items-center gap-1.5 text-sm text-[var(--ink-muted)] hover:text-[var(--ink)]"
        >
          <ArrowLeft className="h-4 w-4" /> Kembali ke Admin
        </Link>

        <header>
          <p className="eyebrow">Kelola Admin</p>
          <h1 className="hero-display-md">Akun Admin</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            Tiap admin punya username + password sendiri. Bikin akun butuh{" "}
            <strong>PIN master</strong> (yang dipakai login PIN). Habis dibuat,
            admin login pakai username + password-nya.
          </p>
        </header>

        <form onSubmit={register} className="soft-card grid gap-3 p-4 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Username *
            </span>
            <input className="soft-input" value={username} onChange={(e) => setUsername(e.target.value)} placeholder="mis. budi" autoComplete="off" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Nama tampilan
            </span>
            <input className="soft-input" value={label} onChange={(e) => setLabel(e.target.value)} placeholder="Budi (opsional)" autoComplete="off" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Password * (min 8)
            </span>
            <input className="soft-input" type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              PIN master *
            </span>
            <input className="soft-input" type="password" value={pin} onChange={(e) => setPin(e.target.value)} autoComplete="off" />
          </label>
          <div className="sm:col-span-2">
            <button type="submit" disabled={busy} className="soft-button-primary inline-flex items-center gap-1.5">
              <UserPlus className="h-4 w-4" /> {busy ? "Membuat…" : "Buat Akun Admin"}
            </button>
          </div>
        </form>

        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Akun Terdaftar ({rows?.length ?? 0})
          </div>
          {rows === null ? (
            slowLoading ? (
              <div className="p-4 text-sm text-[var(--ink-muted)]">
                <p>Akun admin belum kebaca dari staging.</p>
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="mt-3 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
                >
                  Refresh halaman
                </button>
              </div>
            ) : (
              <div className="p-4 text-sm text-[var(--ink-muted)]">Memuat…</div>
            )
          ) : rows.length === 0 ? (
            <div className="p-4 text-sm text-[var(--ink-muted)]">
              Belum ada akun. Bikin akun pertama di atas (pakai PIN master).
            </div>
          ) : (
            rows.map((a) => (
              <div
                key={a._id}
                className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">
                    {a.label || a.username}
                    <span className="ml-1 text-xs font-normal text-[var(--ink-muted)]">@{a.username}</span>
                  </p>
                  <p className="text-xs text-[var(--ink-muted)]">
                    {a.lastLoginAt
                      ? `Login terakhir ${new Date(a.lastLoginAt).toLocaleDateString("id-ID")}`
                      : "Belum pernah login"}
                  </p>
                </div>
                <button
                  onClick={() => remove(a)}
                  className="soft-button-secondary inline-flex items-center gap-1.5 !px-3 !py-1.5 text-xs text-destructive"
                >
                  <Trash2 className="h-3.5 w-3.5" /> Hapus
                </button>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
