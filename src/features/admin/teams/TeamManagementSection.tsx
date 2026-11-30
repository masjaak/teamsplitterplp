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
    <div className="space-y-6 font-['PLP_Member_Interface']">
      <header>
        <h2 className="font-['PLP_Member_Display'] text-[26px] font-bold sm:text-[32px]">Tim</h2>
        <p className="mt-6 text-base text-[var(--ink-secondary)]">
          Katalog identitas tim untuk pendaftaran dan roster.
        </p>
        <p className="mt-1 text-xs text-[var(--ink-muted)]">
          {activeCount} aktif · {inactiveCount} nonaktif
          {slow ? " · setting staging belum kebaca, default semua aktif" : ""}
        </p>
      </header>

      <div
        role="table"
        aria-label="Katalog identitas tim"
        className="border-y border-[var(--line)] bg-[var(--surface)]"
      >
        <div
          role="row"
          className="hidden grid-cols-[minmax(0,2fr)_1fr_1fr_140px] items-center gap-4 border-b border-[var(--line)] bg-[var(--surface-subtle)] px-4 py-3 text-xs font-semibold text-[var(--ink-secondary)] md:grid"
        >
          <span role="columnheader">Tim</span>
          <span role="columnheader">Kode katalog</span>
          <span role="columnheader">Ketersediaan</span>
          <span role="columnheader" className="text-right">
            Aksi
          </span>
        </div>
        {settings === undefined && (
          <p role="status" className="p-4 text-sm">
            Memuat katalog…
          </p>
        )}
        {settings !== undefined && catalog.length === 0 && (
          <p className="p-4 text-sm">Belum ada identitas tim.</p>
        )}
        {catalog.map((t) => {
          const isOff = !t.active;
          return (
            <div
              key={t.slug}
              role="row"
              className="grid grid-cols-1 items-center gap-3 border-b border-[var(--line)] px-4 py-4 last:border-0 md:grid-cols-[minmax(0,2fr)_1fr_1fr_140px] md:gap-4"
            >
              <div role="cell" className="flex min-w-0 items-center gap-3">
                <TeamLogo team={t} size="md" />
                <p className="break-words text-sm font-semibold text-[var(--ink)]">{t.name}</p>
              </div>
              <span role="cell" className="text-sm text-[var(--ink-secondary)]">
                <span className="md:hidden">Kode katalog · </span>
                {t.code}
              </span>
              <span role="cell" className="text-sm text-[var(--ink-secondary)]">
                <span className="md:hidden">Ketersediaan · </span>
                {isOff ? "Nonaktif" : "Aktif"}
              </span>
              <div role="cell">
                <button
                  onClick={() => toggle(t.code, !isOff)}
                  disabled={busy === t.code || (settings === undefined && !slow)}
                  className="soft-button-secondary min-h-12 w-full !px-3 text-sm"
                >
                  {busy === t.code ? "…" : isOff ? "Aktifkan" : "Nonaktifkan"}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <aside className="rounded-md bg-[var(--surface-subtle)] p-4 text-sm text-[var(--ink)]">
        <p className="font-semibold">Identitas turnamen tetap</p>
        <p className="mt-1">
          Ketersediaan katalog tidak mengubah tim pada turnamen yang sudah dibuat.
        </p>
      </aside>
    </div>
  );
}
