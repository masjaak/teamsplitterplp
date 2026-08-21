import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { toast } from "sonner";
import { Trash2, UserPlus, ShieldCheck, ShieldOff, Key, Crown } from "lucide-react";
import {
  ADMIN_ACCESS_CHANGED_EVENT,
  getAdminToken,
  listAdmins,
  createAdminAccount,
  removeAdmin,
  listAdminAccess,
  activateAdmin,
  disableAdmin,
  grantPermission,
  revokePermission,
  bootstrapSuperadmin,
  getCurrentAdminAccess,
  type AdminAccess,
} from "@/lib/admin-auth";
import { resolveAdminAccessPageState, type AdminAccessSnapshot } from "@/lib/admin-access-state";
import { extractErrorMessage } from "@/lib/errors";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";

export const Route = createFileRoute("/admin_/admins")({
  head: () => ({ meta: [{ title: "Kelola Admin — Admin" }] }),
  component: AdminAccountsRoute,
});

const ALL_CAPABILITIES = [
  { key: "tournament_management", label: "Turnamen" },
  { key: "member_review", label: "Verifikasi" },
  { key: "member_database", label: "Database Member" },
  { key: "announcements", label: "Pengumuman" },
  { key: "review_approval", label: "Review Approval" },
  { key: "merch", label: "Merch" },
  { key: "community_settings", label: "Community" },
  { key: "landing_assets", label: "Landing" },
  { key: "backup", label: "Backup" },
  { key: "hermes_ops", label: "Hermes" },
  { key: "analytics", label: "Analytics" },
  { key: "player_badges", label: "Badge" },
  { key: "team_management", label: "Team" },
  { key: "bracket_match", label: "Bracket" },
  { key: "admin_management", label: "Admin" },
];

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
    return <AdminLoginGate pageTitle="Kelola Admin" onUnlock={() => setAuthed(true)} />;
  }
  return (
    <AdminShell currentPath="/admin/admins">
      <AdminAccounts />
    </AdminShell>
  );
}

function AdminAccounts() {
  const [rows, setRows] = useState<AdminRow[] | null>(null);
  const [accessRows, setAccessRows] = useState<AdminAccess[] | null>(null);
  const [myAccess, setMyAccess] = useState<AdminAccessSnapshot | null>(null);
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [label, setLabel] = useState("");
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [bootstrapPin, setBootstrapPin] = useState("");
  const [bootstrapping, setBootstrapping] = useState(false);
  const [expandedAccessId, setExpandedAccessId] = useState<string | null>(null);
  const [grantCap, setGrantCap] = useState("");
  const slowLoading = useSlowLoading(rows === null);

  const pageState = resolveAdminAccessPageState({ loaded: accessLoaded, access: myAccess });
  const isSuperadmin = pageState === "superadmin";

  const reload = useCallback(() => {
    setAccessLoaded(false);
    getCurrentAdminAccess()
      .then((access) => {
        setMyAccess(access);
        if (access?.role === "superadmin" && access.status === "active") {
          return Promise.all([listAdmins(), listAdminAccess()]).then(([admins, accessList]) => {
            setRows(admins as AdminRow[]);
            setAccessRows(accessList);
          });
        }
        setRows(null);
        setAccessRows(null);
      })
      .catch(() => {
        setMyAccess(null);
        setRows(null);
        setAccessRows(null);
      })
      .finally(() => setAccessLoaded(true));
  }, []);
  useEffect(() => reload(), [reload]);

  const create = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || password.length < 8) {
      toast.error("Lengkapi username dan password (min 8).");
      return;
    }
    setBusy(true);
    try {
      await createAdminAccount(username, password, label, selectedPermissions);
      toast.success(`Admin "${username.trim().toLowerCase()}" dibuat.`);
      setUsername("");
      setPassword("");
      setLabel("");
      setSelectedPermissions([]);
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal buat Admin."));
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

  const handleBootstrap = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!bootstrapPin.trim()) {
      toast.error("Masukkan PIN bootstrap Superadmin.");
      return;
    }
    setBootstrapping(true);
    try {
      const result = await bootstrapSuperadmin(bootstrapPin.trim());
      if (result.alreadySuperadmin) {
        toast.info("Akun ini sudah superadmin.");
      } else if (result.bootstrapped) {
        toast.success("Berhasil menjadi superadmin!");
      }
      setBootstrapPin("");
      window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal bootstrap superadmin."));
    } finally {
      setBootstrapping(false);
    }
  };

  const handleActivate = async (accessId: string) => {
    try {
      await activateAdmin(accessId);
      toast.success("Admin diaktifkan.");
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal aktifkan admin."));
    }
  };

  const handleDisable = async (accessId: string) => {
    if (!confirm("Nonaktifkan admin ini?")) return;
    try {
      await disableAdmin(accessId);
      toast.success("Admin dinonaktifkan.");
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal nonaktifkan admin."));
    }
  };

  const handleGrant = async (accessId: string) => {
    if (!grantCap) {
      toast.error("Pilih capability.");
      return;
    }
    try {
      await grantPermission(accessId, grantCap);
      toast.success(`Permission "${grantCap}" diberikan.`);
      setGrantCap("");
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal berikan permission."));
    }
  };

  const handleRevoke = async (accessId: string, capability: string) => {
    try {
      await revokePermission(accessId, capability);
      toast.success(`Permission "${capability}" dicabut.`);
      reload();
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal cabut permission."));
    }
  };

  return (
    <div className="space-y-6">
      <header>
        <p className="eyebrow">Kelola Admin</p>
        <h1 className="hero-display-md">Akun Admin</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Kelola akun admin dan hak akses operasional. Login Admin menggunakan username dan
          password.
        </p>
      </header>

      {pageState === "loading" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-muted)]">
          Memuat status akses admin…
        </div>
      )}

      {pageState === "bootstrap" && (
        <form
          onSubmit={handleBootstrap}
          className="soft-card grid gap-5 p-5 lg:max-w-4xl lg:grid-cols-[minmax(0,1.35fr)_minmax(17rem,0.65fr)] lg:items-end"
        >
          <div className="min-w-0">
            <h2 className="text-lg font-semibold text-[var(--ink)]">Aktifkan Superadmin</h2>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[var(--ink-secondary)]">
              Aktifkan akun admin ini sebagai Superadmin pertama menggunakan PIN bootstrap.
            </p>
          </div>
          <label className="block min-w-0 max-w-md text-sm lg:max-w-none">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              PIN BOOTSTRAP SUPERADMIN
            </span>
            <input
              className="soft-input w-full"
              type="password"
              value={bootstrapPin}
              onChange={(e) => setBootstrapPin(e.target.value)}
              placeholder="Masukkan PIN bootstrap"
              autoComplete="off"
            />
          </label>
          <button
            type="submit"
            disabled={bootstrapping}
            className="soft-button-primary inline-flex w-full items-center justify-center gap-1.5 lg:col-start-2 lg:w-fit lg:justify-self-start"
          >
            <Crown className="h-4 w-4" />
            {bootstrapping ? "Memproses…" : "Aktifkan Superadmin"}
          </button>
        </form>
      )}

      {pageState === "regular" && (
        <div className="soft-card p-4">
          <h2 className="text-base font-semibold text-[var(--ink)]">Akses RBAC</h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Akun aktif ini belum memiliki izin Admin Access. Hubungi Superadmin untuk memberikan
            akses section yang diperlukan.
          </p>
        </div>
      )}

      {pageState === "pending" && (
        <div className="soft-card p-4">
          <h2 className="text-base font-semibold text-[var(--ink)]">
            Akses RBAC menunggu persetujuan
          </h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Akun ini berstatus pending. Superadmin harus mengaktifkan akun dan memilih permission.
          </p>
        </div>
      )}

      {pageState === "waiting" && (
        <div className="soft-card p-4">
          <h2 className="text-base font-semibold text-[var(--ink)]">Akses admin tidak tersedia</h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            {myAccess?.hasSuperadmin
              ? "Superadmin pertama sudah aktif. Hubungi Superadmin untuk memulihkan akses akun ini."
              : "Akun admin ini dinonaktifkan."}
          </p>
        </div>
      )}

      {pageState === "unauthorized" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-secondary)]">
          Sesi admin tidak memiliki identitas akun yang valid. Login ulang untuk melanjutkan.
        </div>
      )}

      {isSuperadmin && (
        <section className="space-y-3">
          <div>
            <h2 className="text-lg font-semibold text-[var(--ink)]">Buat Admin</h2>
            <p className="mt-1 text-sm text-[var(--ink-secondary)]">
              Buat akun aktif dan pilih section yang boleh digunakan Admin ini.
            </p>
          </div>
          <form onSubmit={create} className="soft-card grid gap-4 p-5 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Username *
              </span>
              <input
                className="soft-input"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="mis. budi"
                autoComplete="off"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Nama tampilan
              </span>
              <input
                className="soft-input"
                value={label}
                onChange={(e) => setLabel(e.target.value)}
                placeholder="Budi (opsional)"
                autoComplete="off"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Password * (min 8)
              </span>
              <input
                className="soft-input"
                type="password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                autoComplete="new-password"
              />
            </label>
            <fieldset className="sm:col-span-2">
              <legend className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Section Admin
              </legend>
              <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                {ALL_CAPABILITIES.filter((capability) => capability.key !== "admin_management").map(
                  (capability) => (
                    <label
                      key={capability.key}
                      className="flex items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink-secondary)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPermissions.includes(capability.key)}
                        onChange={(e) =>
                          setSelectedPermissions((current) =>
                            e.target.checked
                              ? [...current, capability.key]
                              : current.filter((permission) => permission !== capability.key),
                          )
                        }
                      />
                      {capability.label}
                    </label>
                  ),
                )}
              </div>
            </fieldset>
            <div className="sm:col-span-2">
              <button
                type="submit"
                disabled={busy}
                className="soft-button-primary inline-flex items-center gap-1.5"
              >
                <UserPlus className="h-4 w-4" /> {busy ? "Membuat…" : "Simpan Admin"}
              </button>
            </div>
          </form>
        </section>
      )}

      {/* Admin Access List (superadmin only) */}
      {isSuperadmin && (
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Hak Akses Admin ({accessRows?.length ?? 0})
          </div>
          {accessRows === null ? (
            <div className="p-4 text-sm text-[var(--ink-muted)]">Memuat…</div>
          ) : accessRows.length === 0 ? (
            <div className="p-4 text-sm text-[var(--ink-muted)]">Belum ada hak akses.</div>
          ) : (
            accessRows.map((a) => {
              const expanded = expandedAccessId === a._id;
              return (
                <div key={a._id} className="border-b border-[var(--line)] last:border-0">
                  <div className="flex items-center gap-3 px-4 py-3">
                    <div className="min-w-0 flex-1">
                      <p className="truncate text-sm font-semibold text-[var(--ink)]">
                        {a.label || a.username}
                        <span className="ml-1 text-xs font-normal text-[var(--ink-muted)]">
                          @{a.username}
                        </span>
                      </p>
                      <div className="mt-1 flex items-center gap-2 text-xs">
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 font-semibold ${
                            a.role === "superadmin"
                              ? "bg-amber-100 text-amber-800"
                              : a.role === "admin"
                                ? "bg-blue-100 text-blue-800"
                                : "bg-gray-100 text-gray-800"
                          }`}
                        >
                          {a.role}
                        </span>
                        <span
                          className={`inline-block rounded-full px-2 py-0.5 font-semibold ${
                            a.status === "active"
                              ? "bg-green-100 text-green-800"
                              : a.status === "disabled"
                                ? "bg-red-100 text-red-800"
                                : "bg-yellow-100 text-yellow-800"
                          }`}
                        >
                          {a.status}
                        </span>
                        <span className="text-[var(--ink-muted)]">
                          {a.permissions.length} permissions
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      {a.status === "active" ? (
                        <button
                          onClick={() => handleDisable(a._id)}
                          className="soft-button-secondary inline-flex items-center gap-1 !px-2.5 !py-1 text-xs text-destructive"
                          title="Nonaktifkan"
                        >
                          <ShieldOff className="h-3.5 w-3.5" />
                        </button>
                      ) : (
                        <button
                          onClick={() => handleActivate(a._id)}
                          className="soft-button-secondary inline-flex items-center gap-1 !px-2.5 !py-1 text-xs text-green-700"
                          title="Aktifkan"
                        >
                          <ShieldCheck className="h-3.5 w-3.5" />
                        </button>
                      )}
                      <button
                        onClick={() => setExpandedAccessId(expanded ? null : a._id)}
                        className="soft-button-secondary inline-flex items-center gap-1 !px-2.5 !py-1 text-xs"
                        title="Kelola permissions"
                      >
                        <Key className="h-3.5 w-3.5" /> {expanded ? "Tutup" : "Kelola"}
                      </button>
                    </div>
                  </div>
                  {expanded && (
                    <div className="border-t border-[var(--line)] bg-[var(--surface-frame)] px-4 py-3">
                      <p className="mb-2 text-xs font-semibold text-[var(--ink-muted)] uppercase">
                        Permissions
                      </p>
                      <div className="flex flex-wrap gap-1.5 mb-3">
                        {a.permissions.length === 0 ? (
                          <span className="text-xs text-[var(--ink-muted)]">Tidak ada</span>
                        ) : (
                          a.permissions.map((cap) => (
                            <span
                              key={cap}
                              className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700"
                            >
                              {ALL_CAPABILITIES.find((c) => c.key === cap)?.label ?? cap}
                              <button
                                onClick={() => handleRevoke(a._id, cap)}
                                className="ml-0.5 text-blue-400 hover:text-blue-700"
                                title="Cabut"
                              >
                                ×
                              </button>
                            </span>
                          ))
                        )}
                      </div>
                      <div className="flex items-center gap-2">
                        <select
                          value={grantCap}
                          onChange={(e) => setGrantCap(e.target.value)}
                          className="soft-input !py-1.5 text-xs"
                        >
                          <option value="">Pilih capability…</option>
                          {ALL_CAPABILITIES.filter((c) => !a.permissions.includes(c.key)).map(
                            (c) => (
                              <option key={c.key} value={c.key}>
                                {c.label}
                              </option>
                            ),
                          )}
                        </select>
                        <button
                          onClick={() => handleGrant(a._id)}
                          disabled={!grantCap}
                          className="soft-button-secondary inline-flex items-center gap-1 !px-2.5 !py-1 text-xs"
                        >
                          <Key className="h-3.5 w-3.5" /> Grant
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })
          )}
        </div>
      )}

      {/* Account List */}
      {isSuperadmin && (
        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Akun Terdaftar ({rows?.length ?? 0})
          </div>
          {rows === null ? (
            slowLoading ? (
              <div className="p-4 text-sm text-[var(--ink-muted)]">
                <p>Akun admin belum termuat.</p>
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
            <div className="p-4 text-sm text-[var(--ink-muted)]">Belum ada akun admin.</div>
          ) : (
            rows.map((a) => (
              <div
                key={a._id}
                className="flex items-center gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0"
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">
                    {a.label || a.username}
                    <span className="ml-1 text-xs font-normal text-[var(--ink-muted)]">
                      @{a.username}
                    </span>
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
      )}
    </div>
  );
}
