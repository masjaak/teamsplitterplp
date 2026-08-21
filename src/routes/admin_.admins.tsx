import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { Clipboard, Key, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import { toast } from "sonner";
import {
  ADMIN_ACCESS_CHANGED_EVENT,
  activateAdmin,
  changeMyAdminPassword,
  createAdminInvite,
  disableAdmin,
  getAdminToken,
  getCurrentAdmin,
  getCurrentAdminAccess,
  grantPermission,
  listAdminAccess,
  listAdminInvites,
  removeAdmin,
  revokeAdminInvite,
  revokePermission,
  updateMyAdminProfile,
  type CurrentAdmin,
  type AdminAccess,
  type AdminInvite,
} from "@/lib/admin-auth";
import { ADMIN_CAPABILITIES } from "@/lib/admin-capabilities";
import {
  resolveAdminAccessPageState,
  resolveEffectiveAdminAccess,
  type AdminAccessSnapshot,
} from "@/lib/admin-access-state";
import { resolveAdminListState } from "@/lib/admin-management-state";
import { extractErrorMessage } from "@/lib/errors";
import { AdminLoginGate } from "@/components/admin/AdminLoginGate";
import { AdminShell } from "@/components/admin/AdminNav";

export const Route = createFileRoute("/admin_/admins")({
  head: () => ({ meta: [{ title: "Kelola Admin — Admin" }] }),
  component: AdminAccountsRoute,
});

type GeneratedInvite = {
  code: string;
  expiresAt: number;
  permissions: string[];
};

const INVITE_CAPABILITIES = ADMIN_CAPABILITIES.filter(
  (capability) => capability.id !== "admin_management",
);

function formatDate(timestamp: number): string {
  return new Date(timestamp).toLocaleString("id-ID", {
    dateStyle: "medium",
    timeStyle: "short",
  });
}

function capabilityLabel(id: string): string {
  return ADMIN_CAPABILITIES.find((capability) => capability.id === id)?.label ?? id;
}

function AdminAccountsRoute() {
  const [authed, setAuthed] = useState(false);
  useEffect(() => setAuthed(getAdminToken() !== null), []);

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
  const [accessRows, setAccessRows] = useState<AdminAccess[] | null>(null);
  const [invites, setInvites] = useState<AdminInvite[] | null>(null);
  const [myProfile, setMyProfile] = useState<CurrentAdmin | null>(null);
  const [myAccess, setMyAccess] = useState<AdminAccessSnapshot | null>(null);
  const [accessLoaded, setAccessLoaded] = useState(false);
  const [adminListError, setAdminListError] = useState(false);
  const [inviteError, setInviteError] = useState(false);
  const [profileError, setProfileError] = useState(false);
  const [selectedPermissions, setSelectedPermissions] = useState<string[]>([]);
  const [expiryDays, setExpiryDays] = useState(7);
  const [generatedInvite, setGeneratedInvite] = useState<GeneratedInvite | null>(null);
  const [busy, setBusy] = useState(false);
  const [profileBusy, setProfileBusy] = useState(false);
  const [profileForm, setProfileForm] = useState({ username: "", displayName: "" });
  const [passwordBusy, setPasswordBusy] = useState(false);
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  });
  const [expandedAccessId, setExpandedAccessId] = useState<string | null>(null);
  const [grantCap, setGrantCap] = useState("");

  const pageState = resolveAdminAccessPageState({ loaded: accessLoaded, access: myAccess });
  const isSuperadmin =
    resolveEffectiveAdminAccess(accessLoaded ? myAccess : undefined).state === "superadmin";
  const adminListState = resolveAdminListState({ rows: accessRows, error: adminListError });

  const loadAdminList = useCallback(() => {
    setAccessRows(null);
    setAdminListError(false);
    listAdminAccess()
      .then(setAccessRows)
      .catch(() => {
        setAccessRows(null);
        setAdminListError(true);
      });
  }, []);

  const loadInvites = useCallback(() => {
    setInvites(null);
    setInviteError(false);
    listAdminInvites()
      .then(setInvites)
      .catch(() => {
        setInvites(null);
        setInviteError(true);
      });
  }, []);

  const loadProfile = useCallback(() => {
    setMyProfile(null);
    setProfileError(false);
    getCurrentAdmin()
      .then((profile) => {
        setMyProfile(profile);
        if (profile) {
          setProfileForm({ username: profile.username, displayName: profile.label });
        }
      })
      .catch(() => setProfileError(true));
  }, []);

  const reload = useCallback(() => {
    setAccessLoaded(false);
    getCurrentAdminAccess()
      .then((access) => {
        setMyAccess(access);
        if (resolveEffectiveAdminAccess(access).state !== "superadmin") {
          setMyProfile(null);
          setAccessRows(null);
          setInvites(null);
          setProfileError(false);
          setAdminListError(false);
          setInviteError(false);
          return;
        }
        loadProfile();
        loadAdminList();
        loadInvites();
      })
      .catch(() => {
        setMyAccess(null);
        setMyProfile(null);
        setAccessRows(null);
        setInvites(null);
      })
      .finally(() => setAccessLoaded(true));
  }, [loadAdminList, loadInvites, loadProfile]);

  useEffect(() => reload(), [reload]);

  const saveProfile = async (event: React.FormEvent) => {
    event.preventDefault();
    setProfileBusy(true);
    try {
      await updateMyAdminProfile(profileForm.username, profileForm.displayName);
      toast.success("Pengaturan profil disimpan.");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menyimpan pengaturan profil."));
    } finally {
      setProfileBusy(false);
    }
  };

  const savePassword = async (event: React.FormEvent) => {
    event.preventDefault();
    if (passwordForm.newPassword !== passwordForm.confirmPassword) {
      toast.error("Konfirmasi password tidak cocok.");
      return;
    }
    setPasswordBusy(true);
    try {
      await changeMyAdminPassword(passwordForm.currentPassword, passwordForm.newPassword);
      setPasswordForm({ currentPassword: "", newPassword: "", confirmPassword: "" });
      toast.success("Password berhasil diubah. Sesi Admin lain sudah dikeluarkan.");
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengubah password."));
    } finally {
      setPasswordBusy(false);
    }
  };

  const generateInvite = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await createAdminInvite(selectedPermissions, expiryDays);
      setGeneratedInvite(result);
      toast.success("PIN Undangan berhasil dibuat.");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal membuat PIN undangan."));
    } finally {
      setBusy(false);
    }
  };

  const copyInvite = async () => {
    if (!generatedInvite) return;
    try {
      await navigator.clipboard.writeText(generatedInvite.code);
      toast.success("PIN berhasil disalin.");
    } catch {
      toast.error("PIN tidak dapat disalin otomatis.");
    }
  };

  const handleRevokeInvite = async (invite: AdminInvite) => {
    try {
      const result = await revokeAdminInvite(invite._id);
      toast.success(result.revoked ? "PIN undangan dicabut." : "PIN undangan sudah kedaluwarsa.");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mencabut PIN undangan."));
    }
  };

  const handleActivate = async (accessId: string) => {
    try {
      await activateAdmin(accessId);
      toast.success("Admin diaktifkan.");
      window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mengaktifkan Admin."));
    }
  };

  const handleDisable = async (accessId: string) => {
    if (!confirm("Nonaktifkan Admin ini?")) return;
    try {
      await disableAdmin(accessId);
      toast.success("Admin dinonaktifkan.");
      window.dispatchEvent(new Event(ADMIN_ACCESS_CHANGED_EVENT));
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menonaktifkan Admin."));
    }
  };

  const handleDelete = async (adminId: string, username: string) => {
    if (!confirm(`Hapus akun Admin "${username}"?`)) return;
    try {
      await removeAdmin(adminId);
      toast.success("Akun Admin dihapus.");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal menghapus Admin."));
    }
  };

  const handleGrant = async (accessId: string) => {
    if (!grantCap) return;
    try {
      await grantPermission(accessId, grantCap);
      toast.success("Akses diberikan.");
      setGrantCap("");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal memberikan akses."));
    }
  };

  const handleRevoke = async (accessId: string, capability: string) => {
    try {
      await revokePermission(accessId, capability);
      toast.success("Akses dicabut.");
      reload();
    } catch (error) {
      toast.error(extractErrorMessage(error, "Gagal mencabut akses."));
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-8">
      <header>
        <p className="eyebrow">Kelola Admin</p>
        <h1 className="hero-display-md">AKUN ADMIN</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          Kelola akun Admin, PIN Undangan Admin, dan akses section operasional.
        </p>
      </header>

      {pageState === "loading" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-muted)]">
          Memuat status akses Admin…
        </div>
      )}
      {pageState === "regular" && (
        <div className="soft-card p-4">
          <h2 className="font-semibold text-[var(--ink)]">Akses Admin terbatas</h2>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Halaman ini hanya dapat dikelola oleh Superadmin.
          </p>
        </div>
      )}
      {pageState === "pending" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-secondary)]">
          Akses Admin masih menunggu persetujuan Superadmin.
        </div>
      )}
      {pageState === "waiting" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-secondary)]">
          Akses Admin tidak tersedia. Hubungi Superadmin.
        </div>
      )}
      {pageState === "unauthorized" && (
        <div className="soft-card p-4 text-sm text-[var(--ink-secondary)]">
          Sesi Admin tidak memiliki akses aktif.
        </div>
      )}

      {isSuperadmin && (
        <>
          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-[var(--ink)]">PENGATURAN SUPERADMIN</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Kelola identitas dan keamanan akun Superadmin yang sedang digunakan.
              </p>
            </div>
            <div className="soft-card grid gap-6 p-5 sm:p-6 lg:grid-cols-2">
              {myProfile ? (
                <>
                  <form onSubmit={saveProfile} className="space-y-4">
                    <div>
                      <label className="text-sm font-semibold text-[var(--ink)]">
                        Username
                        <input
                          value={profileForm.username}
                          onChange={(event) =>
                            setProfileForm((current) => ({
                              ...current,
                              username: event.target.value,
                            }))
                          }
                          className="soft-input mt-1 w-full"
                          autoComplete="username"
                          required
                        />
                      </label>
                    </div>
                    <div>
                      <label className="text-sm font-semibold text-[var(--ink)]">
                        Nama Tampilan
                        <input
                          value={profileForm.displayName}
                          onChange={(event) =>
                            setProfileForm((current) => ({
                              ...current,
                              displayName: event.target.value,
                            }))
                          }
                          className="soft-input mt-1 w-full"
                          required
                        />
                      </label>
                    </div>
                    <div className="grid gap-2 text-sm text-[var(--ink-secondary)] sm:grid-cols-2">
                      <p>
                        <span className="block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                          Role
                        </span>
                        Superadmin
                      </p>
                      <p>
                        <span className="block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                          Status
                        </span>
                        Active
                      </p>
                    </div>
                    <button type="submit" disabled={profileBusy} className="soft-button-primary">
                      {profileBusy ? "Menyimpan…" : "Simpan Profil"}
                    </button>
                  </form>

                  <form
                    onSubmit={savePassword}
                    className="space-y-4 border-t border-[var(--line)] pt-5 lg:border-l lg:border-t-0 lg:pl-6 lg:pt-0"
                  >
                    <div>
                      <h3 className="font-semibold text-[var(--ink)]">Ubah Password</h3>
                      <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                        Sesi lain untuk akun ini akan dikeluarkan setelah perubahan berhasil.
                      </p>
                    </div>
                    <label className="block text-sm font-semibold text-[var(--ink)]">
                      Password Saat Ini
                      <input
                        type="password"
                        value={passwordForm.currentPassword}
                        onChange={(event) =>
                          setPasswordForm((current) => ({
                            ...current,
                            currentPassword: event.target.value,
                          }))
                        }
                        className="soft-input mt-1 w-full"
                        autoComplete="current-password"
                        required
                      />
                    </label>
                    <label className="block text-sm font-semibold text-[var(--ink)]">
                      Password Baru
                      <input
                        type="password"
                        value={passwordForm.newPassword}
                        onChange={(event) =>
                          setPasswordForm((current) => ({
                            ...current,
                            newPassword: event.target.value,
                          }))
                        }
                        className="soft-input mt-1 w-full"
                        autoComplete="new-password"
                        minLength={8}
                        required
                      />
                    </label>
                    <label className="block text-sm font-semibold text-[var(--ink)]">
                      Konfirmasi Password Baru
                      <input
                        type="password"
                        value={passwordForm.confirmPassword}
                        onChange={(event) =>
                          setPasswordForm((current) => ({
                            ...current,
                            confirmPassword: event.target.value,
                          }))
                        }
                        className="soft-input mt-1 w-full"
                        autoComplete="new-password"
                        minLength={8}
                        required
                      />
                    </label>
                    <button type="submit" disabled={passwordBusy} className="soft-button-secondary">
                      {passwordBusy ? "Menyimpan…" : "Ubah Password"}
                    </button>
                  </form>
                </>
              ) : (
                <p className="text-sm text-[var(--ink-muted)]">
                  {profileError ? "Pengaturan akun belum berhasil dimuat." : "Memuat…"}
                </p>
              )}
            </div>
          </section>

          <section className="space-y-4">
            <div>
              <h2 className="text-xl font-semibold text-[var(--ink)]">Buat PIN Undangan Admin</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Pilih section yang boleh digunakan Admin baru. PIN hanya dapat digunakan satu kali.
              </p>
            </div>
            <form onSubmit={generateInvite} className="soft-card space-y-5 p-5 sm:p-6">
              <fieldset>
                <legend className="mb-3 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                  Section Access
                </legend>
                <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                  {INVITE_CAPABILITIES.map((capability) => (
                    <label
                      key={capability.id}
                      className="flex min-h-11 items-center gap-2 rounded-xl border border-[var(--line)] px-3 py-2 text-sm text-[var(--ink-secondary)]"
                    >
                      <input
                        type="checkbox"
                        checked={selectedPermissions.includes(capability.id)}
                        onChange={(event) =>
                          setSelectedPermissions((current) =>
                            event.target.checked
                              ? [...current, capability.id]
                              : current.filter((permission) => permission !== capability.id),
                          )
                        }
                      />
                      <span>{capability.label}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <div className="flex flex-col gap-3 border-t border-[var(--line)] pt-4 sm:flex-row sm:items-end">
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                    Berlaku selama
                  </span>
                  <select
                    value={expiryDays}
                    onChange={(event) => setExpiryDays(Number(event.target.value))}
                    className="soft-input min-w-36"
                  >
                    <option value={1}>1 hari</option>
                    <option value={3}>3 hari</option>
                    <option value={7}>7 hari</option>
                  </select>
                </label>
                <button type="submit" disabled={busy} className="soft-button-primary sm:mb-0.5">
                  {busy ? "Membuat…" : "Generate PIN Undangan"}
                </button>
              </div>
            </form>

            {generatedInvite && (
              <div className="max-w-xl rounded-2xl border border-emerald-200 bg-emerald-50 p-4 text-emerald-950">
                <p className="text-xs font-semibold tracking-wider uppercase">PIN Undangan Admin</p>
                <div className="mt-2 flex flex-col gap-3 sm:flex-row sm:items-center">
                  <code className="min-w-0 flex-1 break-all text-lg font-bold tracking-[0.18em]">
                    {generatedInvite.code}
                  </code>
                  <button
                    type="button"
                    onClick={() => void copyInvite()}
                    className="inline-flex shrink-0 items-center justify-center gap-1.5 rounded-xl border border-emerald-300 px-3 py-2 text-sm font-semibold"
                  >
                    <Clipboard className="h-4 w-4" /> Copy PIN
                  </button>
                </div>
                <p className="mt-3 text-xs">
                  Berlaku sampai {formatDate(generatedInvite.expiresAt)}.
                </p>
                <p className="mt-1 text-xs font-semibold">PIN hanya ditampilkan sekali.</p>
              </div>
            )}
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--ink)]">Undangan Aktif</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Kode asli tidak pernah ditampilkan kembali dari daftar ini.
              </p>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
              {invites === null ? (
                <div className="p-4 text-sm text-[var(--ink-muted)]">
                  {inviteError ? "Daftar undangan belum berhasil dimuat." : "Memuat…"}
                </div>
              ) : invites.filter((invite) => invite.status === "active").length === 0 ? (
                <div className="p-4 text-sm text-[var(--ink-muted)]">
                  Belum ada PIN undangan aktif.
                </div>
              ) : (
                invites
                  .filter((invite) => invite.status === "active")
                  .map((invite) => (
                    <div
                      key={invite._id}
                      className="flex flex-col gap-3 border-b border-[var(--line)] px-4 py-4 last:border-0 sm:flex-row sm:items-center"
                    >
                      <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold text-[var(--ink)]">
                          Berlaku sampai {formatDate(invite.expiresAt)}
                        </p>
                        <p className="mt-1 text-xs text-[var(--ink-muted)]">
                          {invite.permissions.length === 0
                            ? "Tidak ada section dipilih"
                            : invite.permissions.map(capabilityLabel).join(" · ")}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleRevokeInvite(invite)}
                        className="soft-button-secondary inline-flex items-center justify-center gap-1.5 text-xs text-destructive sm:w-auto"
                      >
                        <ShieldOff className="h-3.5 w-3.5" /> Cabut
                      </button>
                    </div>
                  ))
              )}
            </div>
          </section>

          <section className="space-y-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--ink)]">Hak Akses Admin</h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                Perubahan akses berlaku server-side segera.
              </p>
            </div>
            <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
              {adminListState === "loading" ? (
                <div className="p-4 text-sm text-[var(--ink-muted)]">Memuat daftar Admin…</div>
              ) : adminListState === "error" ? (
                <div className="flex flex-wrap items-center gap-3 p-4 text-sm text-[var(--ink-muted)]">
                  <span>Daftar Admin gagal dimuat.</span>
                  <button
                    type="button"
                    onClick={() => void loadAdminList()}
                    className="soft-button-secondary text-xs"
                  >
                    Coba Lagi
                  </button>
                </div>
              ) : adminListState === "empty" ? (
                <div className="p-4 text-sm text-[var(--ink-muted)]">Belum ada Admin lain.</div>
              ) : (
                accessRows?.map((access) => {
                  const expanded = expandedAccessId === access.adminId;
                  const isSuperadminRow = access.role === "superadmin";
                  const hasAccess = Boolean(access.accessId);
                  const roleLabel = isSuperadminRow
                    ? "Superadmin"
                    : access.role === "admin"
                      ? "Admin"
                      : "Belum dikonfigurasi";
                  return (
                    <div
                      key={access.adminId}
                      className="border-b border-[var(--line)] last:border-0"
                    >
                      <div className="flex flex-col gap-3 px-4 py-4 sm:flex-row sm:items-center">
                        <div className="min-w-0 flex-1">
                          <p className="truncate text-sm font-semibold text-[var(--ink)]">
                            {access.label || access.username}
                            <span className="ml-1 text-xs font-normal text-[var(--ink-muted)]">
                              @{access.username}
                            </span>
                          </p>
                          <div className="mt-1 flex flex-wrap items-center gap-2 text-xs">
                            <span className="rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                              {roleLabel}
                            </span>
                            <span className="rounded-full bg-[var(--surface-frame)] px-2 py-0.5 font-semibold text-[var(--ink-secondary)]">
                              {access.status === "unconfigured"
                                ? "Belum dikonfigurasi"
                                : access.status}
                            </span>
                            <span className="text-[var(--ink-muted)]">
                              {isSuperadminRow
                                ? "Semua Section"
                                : access.status === "unconfigured"
                                  ? "Belum dikonfigurasi"
                                  : hasAccess
                                  ? `${access.permissions.length} section`
                                  : "Belum ada section"}
                            </span>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {!isSuperadminRow &&
                            hasAccess &&
                            (access.status === "active" ? (
                              <button
                                type="button"
                                onClick={() => void handleDisable(access.accessId!)}
                                className="soft-button-secondary inline-flex items-center gap-1.5 text-xs text-destructive"
                              >
                                <ShieldOff className="h-3.5 w-3.5" /> Nonaktifkan
                              </button>
                            ) : (
                              <button
                                type="button"
                                onClick={() => void handleActivate(access.accessId!)}
                                className="soft-button-secondary inline-flex items-center gap-1.5 text-xs text-emerald-700"
                              >
                                <ShieldCheck className="h-3.5 w-3.5" /> Aktifkan
                              </button>
                            ))}
                          {!isSuperadminRow && hasAccess && (
                            <button
                              type="button"
                              onClick={() => void handleDelete(access.adminId, access.username)}
                              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs text-destructive"
                            >
                              <Trash2 className="h-3.5 w-3.5" /> Hapus
                            </button>
                          )}
                          {!isSuperadminRow && hasAccess && (
                            <button
                              type="button"
                              onClick={() => setExpandedAccessId(expanded ? null : access.adminId)}
                              className="soft-button-secondary inline-flex items-center gap-1.5 text-xs"
                            >
                              <Key className="h-3.5 w-3.5" /> {expanded ? "Tutup" : "Kelola"}
                            </button>
                          )}
                        </div>
                      </div>
                      {expanded && !isSuperadminRow && (
                        <div className="border-t border-[var(--line)] bg-[var(--surface-frame)] px-4 py-4">
                          <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                            Section yang diizinkan
                          </p>
                          <div className="mb-4 flex flex-wrap gap-1.5">
                            {access.permissions.length === 0 ? (
                              <span className="text-xs text-[var(--ink-muted)]">Tidak ada</span>
                            ) : (
                              access.permissions.map((capability) => (
                                <span
                                  key={capability}
                                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700"
                                >
                                  {capabilityLabel(capability)}
                                  <button
                                    type="button"
                                    onClick={() => void handleRevoke(access.accessId!, capability)}
                                    className="ml-0.5 text-blue-400 hover:text-blue-700"
                                    title="Cabut akses"
                                  >
                                    ×
                                  </button>
                                </span>
                              ))
                            )}
                          </div>
                          <div className="flex flex-col gap-2 sm:flex-row">
                            <select
                              value={grantCap}
                              onChange={(event) => setGrantCap(event.target.value)}
                              className="soft-input text-xs"
                            >
                              <option value="">Pilih section…</option>
                              {INVITE_CAPABILITIES.filter(
                                (capability) => !access.permissions.includes(capability.id),
                              ).map((capability) => (
                                <option key={capability.id} value={capability.id}>
                                  {capability.label}
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              onClick={() => void handleGrant(access.accessId!)}
                              disabled={!grantCap}
                              className="soft-button-secondary inline-flex items-center justify-center gap-1.5 text-xs"
                            >
                              <Key className="h-3.5 w-3.5" /> Beri Akses
                            </button>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })
              )}
            </div>
          </section>
        </>
      )}
    </div>
  );
}
