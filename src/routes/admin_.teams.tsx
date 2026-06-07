import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { ArrowLeft } from "lucide-react";
import { BRANDED_TEAMS } from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";
import { setTeamDisabled } from "@/lib/teams";
import { extractErrorMessage } from "@/lib/errors";
import {
  loginAdmin,
  getAdminToken,
  describeAdminAuthError,
} from "@/lib/admin-auth";
import { getAdminLabel } from "@/lib/admin-session";

export const Route = createFileRoute("/admin_/teams")({
  head: () => ({ meta: [{ title: "Team Management — Admin" }] }),
  component: AdminTeamsRoute,
});

function AdminTeamsRoute() {
  const [unlocked, setUnlocked] = useState<boolean>(() => {
    if (typeof window === "undefined") return false;
    return getAdminToken() !== null;
  });
  useEffect(() => {
    const recheck = () => setUnlocked(getAdminToken() !== null);
    window.addEventListener("focus", recheck);
    return () => window.removeEventListener("focus", recheck);
  }, []);
  if (!unlocked) return <PinGate onUnlock={() => setUnlocked(true)} />;
  return <TeamManagement />;
}

function TeamManagement() {
  const settings = useQuery(anyApi.teams.getTeamCatalogSettings, {}) as
    | { disabledCodes: string[] }
    | undefined;
  const disabled = new Set((settings?.disabledCodes ?? []).map((c) => c.toUpperCase()));
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (code: string, makeDisabled: boolean) => {
    setBusy(code);
    try {
      await setTeamDisabled(code, makeDisabled);
      toast.success(`${code} ${makeDisabled ? "dinonaktifkan" : "diaktifkan"}.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal mengubah status tim."));
    } finally {
      setBusy(null);
    }
  };

  const activeCount = BRANDED_TEAMS.length - disabled.size;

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
          <p className="eyebrow">Team Management</p>
          <h1 className="hero-display-md">Katalog Identitas Tim</h1>
          <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
            {BRANDED_TEAMS.length} identitas tim permanen. Nonaktifkan identitas
            untuk menyembunyikannya dari picker registrasi (data & logo tetap
            aman). Kepemilikan identitas dikelola per-room di panel tim masing-masing.
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {activeCount} aktif · {disabled.size} nonaktif
          </p>
        </header>

        <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
          <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
            <span>Logo</span>
            <span>Tim</span>
            <span>Status</span>
            <span className="text-right">Aksi</span>
          </div>
          {BRANDED_TEAMS.map((t) => {
            const isOff = disabled.has(t.code.toUpperCase());
            return (
              <div
                key={t.slug}
                className={
                  "grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 border-b border-[var(--line)] px-4 py-3 last:border-0 " +
                  (isOff ? "opacity-55" : "")
                }
              >
                <TeamLogo team={t} size="md" />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-[var(--ink)]">{t.name}</p>
                  <span
                    className="mt-0.5 inline-block rounded-full px-1.5 py-0.5 text-[9px] font-bold tracking-wider text-white"
                    style={{ backgroundColor: t.accent }}
                  >
                    {t.code}
                  </span>
                </div>
                <span
                  className={
                    "rounded-full px-2.5 py-0.5 text-[10px] font-semibold tracking-wider uppercase " +
                    (isOff
                      ? "bg-[var(--surface-frame)] text-[var(--ink-muted)]"
                      : "bg-emerald-50 text-emerald-700")
                  }
                >
                  {isOff ? "Nonaktif" : "Aktif"}
                </span>
                <button
                  onClick={() => toggle(t.code, !isOff)}
                  disabled={busy === t.code || settings === undefined}
                  className="soft-button-secondary justify-self-end !px-3 !py-1.5 text-xs"
                >
                  {busy === t.code ? "…" : isOff ? "Aktifkan" : "Nonaktifkan"}
                </button>
              </div>
            );
          })}
        </div>

        <p className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-muted)]">
          Tambah / edit nama, warna, atau upload logo tim baru belum tersedia di
          UI — katalog 20 tim dikurasi di kode (<code>src/lib/branded-teams.ts</code>)
          biar rendering logo di seluruh app tetap stabil.
        </p>
      </div>
    </div>
  );
}

function PinGate({ onUnlock }: { onUnlock: () => void }) {
  const [value, setValue] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!value.trim()) {
      toast.error("PIN belum diisi.");
      return;
    }
    setSubmitting(true);
    try {
      await loginAdmin(value, getAdminLabel());
      onUnlock();
    } catch (err) {
      toast.error(describeAdminAuthError(err));
    } finally {
      setSubmitting(false);
    }
  };
  return (
    <div className="page-shell">
      <div className="page-frame flex min-h-[60vh] items-center justify-center">
        <form onSubmit={submit} className="soft-card w-full max-w-sm space-y-4 p-6">
          <div>
            <p className="eyebrow">Admin</p>
            <h1 className="text-xl font-semibold text-[var(--ink)]">Team Management</h1>
          </div>
          <input
            type="password"
            className="soft-input"
            placeholder="PIN admin"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            autoFocus
          />
          <button
            type="submit"
            className="soft-button-primary w-full justify-center"
            disabled={submitting}
          >
            {submitting ? "Memverifikasi…" : "Buka"}
          </button>
        </form>
      </div>
    </div>
  );
}
