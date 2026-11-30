import { Key, ShieldCheck, ShieldOff, Trash2 } from "lucide-react";
import type { Dispatch, SetStateAction } from "react";
import type { AdminAccess } from "@/lib/admin-auth";
import type { AdminListState } from "@/lib/admin-management-state";
import { capabilityLabel, INVITE_CAPABILITIES } from "./model";
import { AdminRecordTable } from "../shared/AdminPage";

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

  const open = accessRows?.find(
    (access) => access.adminId === expandedAccessId && access.role !== "superadmin",
  );

  return (
    <section className="space-y-3">
      <div>
        <h2 className="text-lg font-semibold text-[var(--ink)]">Hak Akses Admin</h2>
        <p className="mt-1 text-sm text-[var(--ink-secondary)]">
          Perubahan akses berlaku server-side segera.
        </p>
      </div>
      {adminListState === "error" ? (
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
      ) : (
        <AdminRecordTable<AdminAccess>
          label="Akun admin"
          template="minmax(0,1.4fr) minmax(0,1fr) minmax(0,.7fr) minmax(0,1.6fr)"
          loadingText="Memuat daftar Admin…"
          emptyText="Belum ada Admin lain."
          rows={adminListState === "loading" ? undefined : (accessRows ?? [])}
          rowKey={(access) => access.adminId}
          columns={[
            {
              header: "Akun",
              kind: "title",
              cell: (access) => (
                <>
                  {access.label || access.username}
                  <span className="ml-1 text-xs font-normal text-[var(--ink-muted)]">
                    @{access.username}
                  </span>
                </>
              ),
            },
            { header: "Akses", cell: accessSummary },
            {
              header: "Status",
              cell: (access) =>
                access.status === "unconfigured" ? "Belum dikonfigurasi" : access.status,
            },
            {
              header: "Aksi",
              kind: "actions",
              cell: (access) => {
                const expanded = expandedAccessId === access.adminId;
                const isSuperadminRow = access.role === "superadmin";
                const hasAccess = Boolean(access.accessId);
                return (
                  <>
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
                  </>
                );
              },
            },
          ]}
        />
      )}
      {open && (
        <div className="rounded-md border border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-4">
          <p className="mb-2 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            Section yang diizinkan · @{open.username}
          </p>
          <div className="mb-4 flex flex-wrap gap-1.5">
            {open.permissions.length === 0 ? (
              <span className="text-xs text-[var(--ink-muted)]">Tidak ada</span>
            ) : (
              open.permissions.map((capability) => (
                <span
                  key={capability}
                  className="inline-flex items-center gap-1 rounded-full bg-blue-50 px-2 py-0.5 text-xs text-blue-700"
                >
                  {capabilityLabel(capability)}
                  <button
                    type="button"
                    onClick={() => void handleRevoke(open.accessId!, capability)}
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
                (capability) => !open.permissions.includes(capability.id),
              ).map((capability) => (
                <option key={capability.id} value={capability.id}>
                  {capability.label}
                </option>
              ))}
            </select>
            <button
              type="button"
              onClick={() => void handleGrant(open.accessId!)}
              disabled={!grantCap}
              className="soft-button-secondary inline-flex items-center justify-center gap-1.5 text-xs"
            >
              <Key className="h-3.5 w-3.5" /> Beri Akses
            </button>
          </div>
        </div>
      )}
    </section>
  );
}

function accessSummary(access: AdminAccess) {
  if (access.role === "superadmin") return "Superadmin · Semua Section";
  if (access.status === "unconfigured") return "Belum dikonfigurasi";
  const role = access.role === "admin" ? "Admin" : "Belum dikonfigurasi";
  return `${role} · ${access.accessId ? `${access.permissions.length} section` : "Belum ada section"}`;
}
