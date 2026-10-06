import { useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { X, AlertTriangle } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { useAdminMutation } from "@/lib/use-admin-mutation";
import { type MemberStatus } from "@/lib/member-import";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { type MemberRowDto } from "./../types";
import { DetailRow, StatusBadge } from "./MemberDatabasePresentation";

export function DetailDrawer({ row, onClose }: { row: MemberRowDto; onClose: () => void }) {
  const adminToken = getAdminToken();
  const fullRow = useQuery(
    anyApi.memberDatabase.getMemberDatabaseRowDetail,
    adminToken ? { adminToken, rowId: row._id as never } : "skip",
  ) as MemberRowDto | undefined;
  let rawPretty = fullRow?.rawRow ?? "Memuat raw data…";
  try {
    if (fullRow?.rawRow) rawPretty = JSON.stringify(JSON.parse(fullRow.rawRow), null, 2);
  } catch {
    // keep as-is
  }
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="soft-card max-h-[85vh] w-full max-w-lg overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--ink)]">
            {row.displayName ?? row.mlbbNickname ?? "Member"}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>
        <div className="mt-3 space-y-1.5 text-sm">
          <DetailRow label="Status" value={<StatusBadge status={row.status} />} />
          <DetailRow label="Username PLP" value={row.plpUsername ?? "—"} />
          <DetailRow label="Nickname MLBB" value={row.mlbbNickname ?? "—"} />
          <DetailRow label="ID MLBB" value={row.mlbbId ?? "—"} />
          <DetailRow label="Role / Rank" value={`${row.role ?? "—"} / ${row.rank ?? "—"}`} />
          <DetailRow
            label="Kota / Provinsi"
            value={`${row.city ?? "—"} / ${row.province ?? "—"}`}
          />
          <DetailRow label="Email" value={row.email ?? "—"} />
          <DetailRow label="No. HP / WA" value={row.phone ?? "—"} />
          <DetailRow label="Duplicate key" value={row.duplicateKey ?? "—"} />
        </div>
        <div className="mt-3">
          <p className="text-[10px] tracking-wider text-[var(--ink-muted)] uppercase">Raw row</p>
          <pre className="mt-1 max-h-48 overflow-auto rounded-lg border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-[11px] text-[var(--ink-secondary)]">
            {rawPretty}
          </pre>
        </div>
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Row Edit drawer
// ---------------------------------------------------------------------------

const EDIT_STATUS_OPTIONS: MemberStatus[] = [
  "unclaimed",
  "claimed",
  "needs_review",
  "duplicate",
  "inactive",
];

export function RowEditDrawer({ row, onClose }: { row: MemberRowDto; onClose: () => void }) {
  const update = useAdminMutation(anyApi.memberDatabaseAdmin.updateMemberDatabaseRow);
  const [form, setForm] = useState({
    displayName: row.displayName ?? "",
    plpUsername: row.plpUsername ?? "",
    mlbbNickname: row.mlbbNickname ?? "",
    mlbbId: row.mlbbId ?? "",
    role: row.role ?? "",
    rank: row.rank ?? "",
    city: row.city ?? "",
    province: row.province ?? "",
    email: row.email ?? "",
    phone: row.phone ?? "",
    status: row.status as MemberStatus,
  });
  const [busy, setBusy] = useState(false);

  const set = (k: keyof typeof form, v: string) => setForm((f) => ({ ...f, [k]: v }));

  async function save() {
    setBusy(true);
    try {
      await update({
        rowId: row._id as never,
        patch: {
          displayName: form.displayName,
          plpUsername: form.plpUsername,
          mlbbNickname: form.mlbbNickname,
          mlbbId: form.mlbbId,
          role: form.role,
          rank: form.rank,
          city: form.city,
          province: form.province,
          email: form.email,
          phone: form.phone,
          status: form.status,
        },
      });
      toast.success("Data member berhasil diperbarui.");
      onClose();
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal update data member."));
    } finally {
      setBusy(false);
    }
  }

  const fields: { key: keyof typeof form; label: string }[] = [
    { key: "displayName", label: "Nama" },
    { key: "plpUsername", label: "Username PLP" },
    { key: "mlbbNickname", label: "Nickname MLBB" },
    { key: "mlbbId", label: "ID MLBB" },
    { key: "role", label: "Role" },
    { key: "rank", label: "Rank" },
    { key: "city", label: "Kota" },
    { key: "province", label: "Provinsi" },
    { key: "email", label: "Email" },
    { key: "phone", label: "No. HP / WA" },
  ];

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4"
      onClick={onClose}
    >
      <div
        className="soft-card max-h-[88vh] w-full max-w-lg overflow-y-auto p-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-[var(--ink)]">Edit Data Member</h3>
          <button
            type="button"
            onClick={onClose}
            className="text-[var(--ink-muted)] hover:text-[var(--ink)]"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        {row.status === "claimed" && (
          <div className="mt-3 flex items-start gap-2 rounded-lg border border-amber-300 bg-amber-50 p-3 text-xs text-amber-800">
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <span>Data ini sudah tersambung ke akun member. Edit dengan hati-hati, pak.</span>
          </div>
        )}

        <div className="mt-4 grid gap-3 sm:grid-cols-2">
          {fields.map((f) => (
            <label key={f.key} className="block">
              <span className="text-xs font-semibold text-[var(--ink-muted)]">{f.label}</span>
              <input
                value={form[f.key]}
                onChange={(e) => set(f.key, e.target.value)}
                className="soft-input mt-1 w-full"
              />
            </label>
          ))}
          <label className="block">
            <span className="text-xs font-semibold text-[var(--ink-muted)]">Status</span>
            <SoftSelect
              value={form.status}
              onValueChange={(value) => set("status", value)}
              triggerClassName="mt-1 w-full"
            >
              {EDIT_STATUS_OPTIONS.map((s) => (
                <SoftSelectItem key={s} value={s}>
                  {s}
                </SoftSelectItem>
              ))}
            </SoftSelect>
          </label>
        </div>

        <div className="mt-5 flex gap-2">
          <button
            type="button"
            onClick={save}
            disabled={busy}
            className="soft-button-primary disabled:opacity-50"
          >
            {busy ? "Menyimpan…" : "Simpan Perubahan"}
          </button>
          <button type="button" onClick={onClose} className="soft-button-secondary">
            Batal
          </button>
        </div>
      </div>
    </div>
  );
}
