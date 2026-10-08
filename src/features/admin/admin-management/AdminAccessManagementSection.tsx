import { Key, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { AdminAccess } from "@/lib/admin-auth";
import type { AdminListState } from "@/lib/admin-management-state";
import { capabilityLabel, INVITE_CAPABILITIES } from "./model";

type Props = {
  adminListState: AdminListState;
  accessRows: AdminAccess[] | null;
  onLoadAdminList: () => void;
  expandedAccessId: string | null;
  setExpandedAccessId: Dispatch<SetStateAction<string | null>>;
  grantCap: string;
  setGrantCap: Dispatch<SetStateAction<string>>;
  onActivate: (accessId: string) => void | Promise<void>;
  onDisable: (accessId: string) => void | Promise<void>;
  onDelete: (adminId: string, username: string) => void | Promise<void>;
  onGrant: (accessId: string) => void | Promise<void>;
  onRevoke: (accessId: string, capability: string) => void | Promise<void>;
};

export function AdminAccessManagementSection(props: Props) {
  const {
    adminListState,
    accessRows,
    onLoadAdminList: loadAdminList,
    expandedAccessId,
    setExpandedAccessId,
    grantCap,
    setGrantCap,
    onActivate: handleActivate,
    onDisable: handleDisable,
    onDelete: handleDelete,
    onGrant: handleGrant,
    onRevoke: handleRevoke,
  } = props;

  return (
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
              <div key={access.adminId} className="border-b border-[var(--line)] last:border-0">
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
                        {access.status === "unconfigured" ? "Belum dikonfigurasi" : access.status}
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
  );
}
