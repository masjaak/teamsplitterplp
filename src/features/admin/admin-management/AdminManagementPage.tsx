import { useCallback, useEffect, useState } from "react";
import { toast } from "sonner";
import {
  ADMIN_ACCESS_CHANGED_EVENT,
  activateAdmin,
  changeMyAdminPassword,
  createAdminInvite,
  disableAdmin,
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
import {
  resolveAdminAccessPageState,
  resolveEffectiveAdminAccess,
  type AdminAccessSnapshot,
} from "@/lib/admin-access-state";
import { resolveAdminListState } from "@/lib/admin-management-state";
import { extractErrorMessage } from "@/lib/errors";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ADMIN_TAB, ADMIN_TAB_LIST, AdminNote, AdminPageHeader } from "../shared/AdminPage";
import { type GeneratedInvite } from "./model";
import { AdminProfileSecuritySection } from "./AdminProfileSecuritySection";
import { AdminInvitationSections } from "./AdminInvitationSections";
import { AdminAccessManagementSection } from "./AdminAccessManagementSection";

export function AdminManagementPage() {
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
    <div className="mx-auto max-w-6xl space-y-6">
      <AdminPageHeader
        title="Kelola admin"
        description="Kelola akun Admin, PIN Undangan Admin, dan akses section operasional."
      />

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
        <Tabs defaultValue="account" className="space-y-6">
          <AdminNote title="Khusus Superadmin">
            Akses pengelolaan admin tidak dapat dibagikan melalui capability biasa.
          </AdminNote>
          <TabsList className={ADMIN_TAB_LIST} aria-label="Bagian Kelola admin">
            <TabsTrigger value="account" className={ADMIN_TAB}>
              Akun saya
            </TabsTrigger>
            <TabsTrigger value="invites" className={ADMIN_TAB}>
              Undangan
            </TabsTrigger>
            <TabsTrigger value="access" className={ADMIN_TAB}>
              Hak akses
            </TabsTrigger>
          </TabsList>
          <TabsContent value="account">
            <AdminProfileSecuritySection
              myProfile={myProfile}
              profileError={profileError}
              profileForm={profileForm}
              setProfileForm={setProfileForm}
              profileBusy={profileBusy}
              onSaveProfile={saveProfile}
              passwordForm={passwordForm}
              setPasswordForm={setPasswordForm}
              passwordBusy={passwordBusy}
              onSavePassword={savePassword}
            />
          </TabsContent>
          <TabsContent value="invites" className="space-y-8">
            <AdminInvitationSections
              invites={invites}
              inviteError={inviteError}
              generatedInvite={generatedInvite}
              selectedPermissions={selectedPermissions}
              setSelectedPermissions={setSelectedPermissions}
              expiryDays={expiryDays}
              setExpiryDays={setExpiryDays}
              busy={busy}
              onGenerateInvite={generateInvite}
              onCopyInvite={copyInvite}
              onRevokeInvite={handleRevokeInvite}
            />
          </TabsContent>
          <TabsContent value="access">
            <AdminAccessManagementSection
              adminListState={adminListState}
              accessRows={accessRows}
              onLoadAdminList={loadAdminList}
              expandedAccessId={expandedAccessId}
              setExpandedAccessId={setExpandedAccessId}
              grantCap={grantCap}
              setGrantCap={setGrantCap}
              onActivate={handleActivate}
              onDisable={handleDisable}
              onDelete={handleDelete}
              onGrant={handleGrant}
              onRevoke={handleRevoke}
            />
          </TabsContent>
        </Tabs>
      )}
    </div>
  );
}
