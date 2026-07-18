// /map — community distribution, sourced from Database Member.
//
// Phase 4: counts come from memberDatabaseRows (usable statuses only:
// claimed + unclaimed; duplicate/inactive/needs_review excluded) via the
// PUBLIC aggregate query getMemberDistributionFromDatabase. Aggregate
// counts only — no names, email, phone, or raw rows are exposed here.

import { createFileRoute } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { MapPin, Users, Link2, CircleHelp } from "lucide-react";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";

export const Route = createFileRoute("/map")({
  head: () => ({ meta: [{ title: "Penyebaran Member PLP — Pak Login Pak" }] }),
  component: MapPage,
});

type ProvinceDist = {
  province: string;
  count: number;
  claimedCount: number;
  unclaimedCount: number;
  cities: Array<{ city: string; count: number }>;
};

type Distribution = {
  totalMembers: number;
  totalClaimed: number;
  totalUnclaimed: number;
  totalCities: number;
  totalProvinces: number;
  unknownLocationCount: number;
  capped: boolean;
  provinces: ProvinceDist[];
};

function MapPage() {
  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl py-8">
        <header className="mb-6">
          <p className="eyebrow">Komunitas</p>
          <h1 className="hero-display-md mt-1">Penyebaran Member PLP</h1>
          <p className="mt-2 text-sm text-[var(--ink-secondary)]">
            Data dihitung dari Database Member yang aktif.
          </p>
        </header>
        <RouteErrorBoundary
          fallback={(retry) => (
            <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
              <MapPin className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
              <div>
                <p className="text-base font-semibold text-[var(--ink)]">
                  Peta member belum berhasil dimuat.
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Data lokasi tidak berubah. Coba sambungkan kembali.
                </p>
              </div>
              <button type="button" onClick={retry} className="soft-button-secondary mt-1 text-xs">
                Coba Lagi
              </button>
            </div>
          )}
        >
          <MapData />
        </RouteErrorBoundary>
      </div>
    </main>
  );
}

function MapData() {
  const dist = useQuery(anyApi.memberDirectory.getMemberDistributionFromDatabase, {}) as
    | Distribution
    | undefined;
  const loading = dist === undefined;
  const slowLoading = useSlowLoading(loading);

  if (loading) {
    return slowLoading ? (
      <div className="soft-card p-6 text-center text-sm text-[var(--ink-muted)]">
        Menghitung sebaran member…
      </div>
    ) : null;
  }

  if (dist.totalMembers === 0) {
    return (
      <div className="soft-card flex flex-col items-center gap-3 p-10 text-center">
        <MapPin className="h-7 w-7 text-[var(--ink-muted)]" aria-hidden />
        <p className="text-sm text-[var(--ink-secondary)]">
          Belum ada data member aktif. Import database member dulu dari Admin.
        </p>
      </div>
    );
  }

  return (
    <>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        <StatCard
          icon={<Users className="h-4 w-4" />}
          label="Member aktif"
          value={dist.totalMembers}
        />
        <StatCard
          icon={<Link2 className="h-4 w-4" />}
          label="Tersambung"
          value={dist.totalClaimed}
        />
        <StatCard label="Belum tersambung" value={dist.totalUnclaimed} />
        <StatCard label="Kota" value={dist.totalCities} />
        <StatCard label="Provinsi" value={dist.totalProvinces} />
        {dist.unknownLocationCount > 0 && (
          <StatCard
            icon={<CircleHelp className="h-4 w-4" />}
            label="Tanpa domisili"
            value={dist.unknownLocationCount}
          />
        )}
      </div>
      {dist.capped && (
        <p className="mt-3 text-xs text-[var(--ink-muted)]" role="status">
          Sebagian data member ditampilkan untuk menjaga performa.
        </p>
      )}
      <div className="mt-6 space-y-3">
        {dist.provinces.map((province) => (
          <details key={province.province} className="soft-card overflow-hidden p-0">
            <summary className="flex cursor-pointer items-center justify-between gap-3 p-4">
              <span className="font-semibold text-[var(--ink)]">{province.province}</span>
              <span className="text-sm text-[var(--ink-muted)]">
                {province.count} member · {province.claimedCount} tersambung
              </span>
            </summary>
            <div className="border-t border-[var(--line)] px-4 py-3">
              {province.cities.length === 0 ? (
                <p className="text-xs text-[var(--ink-muted)]">Kota belum diisi.</p>
              ) : (
                <ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm text-[var(--ink-secondary)] sm:grid-cols-3">
                  {province.cities.map((city) => (
                    <li key={city.city} className="flex items-center justify-between gap-2">
                      <span className="truncate">{city.city}</span>
                      <span className="text-[var(--ink-muted)]">{city.count}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </details>
        ))}
      </div>
    </>
  );
}

function StatCard({
  icon,
  label,
  value,
}: {
  icon?: React.ReactNode;
  label: string;
  value: number;
}) {
  return (
    <div className="soft-card p-4">
      <div className="flex items-center gap-1.5 text-[var(--ink-muted)]">
        {icon}
        <p className="text-[10px] tracking-wider uppercase">{label}</p>
      </div>
      <p className="mt-1 text-2xl font-bold text-[var(--ink)]">{value}</p>
    </div>
  );
}
