import { Link } from "@tanstack/react-router";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { BRANDED_TEAMS, type BrandedTeam } from "@/lib/branded-teams";
import { TeamLogo } from "@/components/ui/team-badge";
import { setTeamDisabled } from "@/lib/teams";
import { extractErrorMessage } from "@/lib/errors";
import { getAdminToken } from "@/lib/admin-auth";
import { callSupabaseAdmin, isSupabaseAdminRuntime } from "@/lib/plp-supabase-admin";
import { getSupabaseDevRoomsEnvFromVite } from "@/lib/plp-supabase-dev-config";

type CatalogSettings = {
  disabledCodes: string[];
  catalog: Array<BrandedTeam & { active: boolean }>;
};
type TeamCatalogDocument = { _id: string; disabledCodes?: string[] } | null;
type ToggleTeam = (code: string, disabled: boolean) => Promise<unknown>;

export function TeamManagement() {
  return isSupabaseAdminRuntime(getSupabaseDevRoomsEnvFromVite()) ? (
    <SupabaseTeamManagement />
  ) : (
    <ConvexTeamManagement />
  );
}

function ConvexTeamManagement() {
  const settings = useQuery(anyApi.teams.getTeamCatalogSettings, {}) as CatalogSettings | undefined;
  return <TeamManagementView settings={settings} toggleTeam={setTeamDisabled} />;
}

// The source teamCatalog collection equals BRANDED_TEAMS (same 40 codes and order);
// only the admin-editable disabled list lives in teamCatalogSettings.
function SupabaseTeamManagement() {
  const env = getSupabaseDevRoomsEnvFromVite();
  const adminToken = getAdminToken();
  const queryClient = useQueryClient();
  const queryKey = ["plp-admin", "teamCatalogSettings"];
  const query = useTanstackQuery({
    queryKey,
    enabled: Boolean(adminToken),
    queryFn: () =>
      callSupabaseAdmin<TeamCatalogDocument>(env, "getAdminSettings", {
        adminToken,
        collection: "teamCatalogSettings",
      }),
  });
  if (query.isError) {
    return (
      <p role="alert" className="rounded-xl border border-[var(--line)] p-4 text-sm">
        {extractErrorMessage(query.error, "Katalog tim tidak dapat dibaca.")}
      </p>
    );
  }
  const document = query.data;
  const disabledCodes = document?.disabledCodes ?? [];
  const settings: CatalogSettings | undefined =
    query.data === undefined
      ? undefined
      : {
          disabledCodes,
          catalog: BRANDED_TEAMS.map((team) => ({
            ...team,
            active: !disabledCodes.includes(team.code),
          })),
        };
  const toggleTeam: ToggleTeam = async (code, disabled) => {
    if (!document) throw new Error("Setting katalog tim belum tersedia.");
    const next = disabled
      ? [...new Set([...disabledCodes, code])]
      : disabledCodes.filter((item) => item !== code);
    const saved = await callSupabaseAdmin<TeamCatalogDocument>(env, "saveAdminSettings", {
      adminToken,
      collection: "teamCatalogSettings",
      id: document._id,
      patch: { disabledCodes: next },
    });
    queryClient.setQueryData(queryKey, saved);
  };
  return <TeamManagementView settings={settings} toggleTeam={toggleTeam} />;
}

function TeamManagementView({
  settings,
  toggleTeam,
}: {
  settings: CatalogSettings | undefined;
  toggleTeam: ToggleTeam;
}) {
  const [slow, setSlow] = useState(false);
  useEffect(() => {
    if (settings !== undefined) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), 3000);
    return () => window.clearTimeout(t);
  }, [settings]);
  const catalog = settings?.catalog ?? [];
  const [busy, setBusy] = useState<string | null>(null);

  const toggle = async (code: string, makeDisabled: boolean) => {
    setBusy(code);
    try {
      await toggleTeam(code, makeDisabled);
      toast.success(`${code} ${makeDisabled ? "dinonaktifkan" : "diaktifkan"}.`);
    } catch (e) {
      toast.error(extractErrorMessage(e, "Gagal mengubah status tim."));
    } finally {
      setBusy(null);
    }
  };

  const activeCount = catalog.filter((team) => team.active).length;
  const inactiveCount = catalog.length - activeCount;

  return (
    <div className="space-y-6">
      <nav aria-label="Breadcrumb" className="text-sm text-[var(--ink-muted)]">
        <Link to="/admin">Dashboard</Link> / Team Management
      </nav>
      <header>
        <p className="eyebrow">Team Management</p>
        <h1 className="hero-display-md">Katalog Identitas Tim</h1>
        <p className="mt-2 max-w-2xl text-sm text-[var(--ink-secondary)]">
          {catalog.length} identitas tim permanen. Nonaktifkan identitas untuk menyembunyikannya
          dari picker registrasi (data & logo tetap aman). Kepemilikan identitas dikelola per-room
          di panel tim masing-masing.
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {activeCount} aktif · {inactiveCount} nonaktif
          {slow ? " · setting staging belum kebaca, default semua aktif" : ""}
        </p>
      </header>

      <div className="overflow-hidden rounded-2xl border border-[var(--line)] bg-[var(--surface)]">
        <div className="grid grid-cols-[auto_1fr_auto_auto] items-center gap-3 border-b border-[var(--line)] bg-[var(--surface-frame)] px-4 py-2.5 text-[11px] font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
          <span>Logo</span>
          <span>Tim</span>
          <span>Status</span>
          <span className="text-right">Aksi</span>
        </div>
        {catalog.map((t) => {
          const isOff = !t.active;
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
                disabled={busy === t.code || (settings === undefined && !slow)}
                className="soft-button-secondary justify-self-end !px-3 !py-1.5 text-xs"
              >
                {busy === t.code ? "…" : isOff ? "Aktifkan" : "Nonaktifkan"}
              </button>
            </div>
          );
        })}
      </div>

      <p className="rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] p-3 text-xs text-[var(--ink-muted)]">
        Tambah / edit nama, warna, atau upload logo tim baru belum tersedia di UI — katalog dikurasi
        di kode (<code>src/lib/branded-teams.ts</code>) biar rendering logo di seluruh app tetap
        stabil.
      </p>
    </div>
  );
}
