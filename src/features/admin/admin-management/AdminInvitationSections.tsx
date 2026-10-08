import { Clipboard, ShieldOff } from "lucide-react";
import type { Dispatch, FormEvent, SetStateAction } from "react";
import type { AdminInvite } from "@/lib/admin-auth";
import { capabilityLabel, formatDate, INVITE_CAPABILITIES, type GeneratedInvite } from "./model";

type Props = {
  invites: AdminInvite[] | null;
  inviteError: boolean;
  generatedInvite: GeneratedInvite | null;
  selectedPermissions: string[];
  setSelectedPermissions: Dispatch<SetStateAction<string[]>>;
  expiryDays: number;
  setExpiryDays: Dispatch<SetStateAction<number>>;
  busy: boolean;
  onGenerateInvite: (event: FormEvent<HTMLFormElement>) => void | Promise<void>;
  onCopyInvite: () => void | Promise<void>;
  onRevokeInvite: (invite: AdminInvite) => void | Promise<void>;
};

export function AdminInvitationSections(props: Props) {
  const {
    invites,
    inviteError,
    generatedInvite,
    selectedPermissions,
    setSelectedPermissions,
    expiryDays,
    setExpiryDays,
    busy,
    onGenerateInvite: generateInvite,
    onCopyInvite: copyInvite,
    onRevokeInvite: handleRevokeInvite,
  } = props;

  return (
    <>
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
            <p className="mt-3 text-xs">Berlaku sampai {formatDate(generatedInvite.expiresAt)}.</p>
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
            <div className="p-4 text-sm text-[var(--ink-muted)]">Belum ada PIN undangan aktif.</div>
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
    </>
  );
}
