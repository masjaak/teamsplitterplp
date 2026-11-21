import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { Loader2, MapPinned } from "lucide-react";
import type { CityData } from "@/services/locationAggregator";
import type { SnapshotData } from "@/lib/distribution-snapshots";
import {
  buildProvinceStats,
  communityMetrics,
  type ProvinceStat,
} from "@/services/provinceIntelligence";
import { computeGrowth } from "@/services/growth";
import { computeHealth } from "@/services/communityHealth";
import { canonProvince, CHOROPLETH_SCALE } from "@/services/provinceGeo";
import type { MapMode } from "@/components/distribution-map/DistributionMap";
import { DatasetInfoCard } from "@/components/distribution-map/DatasetInfoCard";
import { ExecutiveSummary } from "@/components/distribution-map/ExecutiveSummary";
import { CoverageAnalytics } from "@/components/distribution-map/CoverageAnalytics";
import { IntelligenceMetrics } from "@/components/distribution-map/IntelligenceMetrics";
import { MapModeToggle } from "@/components/distribution-map/MapModeToggle";
import { RegionalLeaderboard } from "@/components/distribution-map/RegionalLeaderboard";
import { CommunityHealthCard } from "@/components/distribution-map/CommunityHealthCard";
import { RegionComparison } from "@/components/distribution-map/RegionComparison";
import { LegendTable } from "@/components/distribution-map/LegendTable";
import { ProvinceDetailPanel } from "@/components/distribution-map/ProvinceDetailPanel";
import { RegionDrawer } from "@/components/distribution-map/RegionDrawer";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { useSupabaseDevPublicDistributionMapData } from "@/lib/plp-supabase-public-distribution";

const DistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

export const Route = createFileRoute("/distribution-map")({
  head: () => ({
    meta: [
      { title: "Sebaran Member - Pak Login Pak" },
      { name: "description", content: "Sebaran member Pak Login Pak di seluruh Indonesia." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const {
    enabled: supabaseMapEnabled,
    live,
    previousData,
    isPending: supabaseMapPending,
    isError: supabaseMapError,
    refetch: refetchSupabaseMap,
  } = useSupabaseDevPublicDistributionMapData();

  const liveData = useMemo<SnapshotData | null>(() => {
    if (!live) return null;
    return { cities: live.cities, provinces: live.provinces };
  }, [live]);
  const [mode, setMode] = useState<MapMode>("markers");
  const [focusCity, setFocusCity] = useState<CityData | null>(null);
  const [drawerCity, setDrawerCity] = useState<CityData | null>(null);
  const [province, setProvince] = useState<ProvinceStat | null>(null);

  const cities = liveData?.cities ?? [];

  const sortedCities = useMemo(() => [...cities].sort((a, b) => b.count - a.count), [cities]);
  const stats = useMemo(() => buildProvinceStats(cities), [cities]);
  const metrics = useMemo(() => communityMetrics(cities, stats), [cities, stats]);
  const health = useMemo(() => computeHealth(cities, stats), [cities, stats]);
  const growth = useMemo(
    () => computeGrowth(liveData ?? { cities: [], provinces: [] }, previousData),
    [liveData, previousData],
  );

  const membersByProvince = useMemo(() => {
    const m = new Map<string, number>();
    for (const s of stats) m.set(canonProvince(s.province), s.members);
    return m;
  }, [stats]);
  const statByCanon = useMemo(() => {
    const m = new Map<string, ProvinceStat>();
    for (const s of stats) m.set(canonProvince(s.province), s);
    return m;
  }, [stats]);

  const handleSelectCity = (city: CityData) => {
    setFocusCity({ ...city });
    setDrawerCity(city);
  };
  const flyToProvince = (provinceName: string) => {
    const top = cities
      .filter((c) => c.province === provinceName)
      .sort((a, b) => b.count - a.count)[0];
    if (top) setFocusCity({ ...top });
  };
  const openProvinceByName = (provinceName: string) => {
    const s = stats.find((x) => x.province === provinceName);
    if (s) {
      setProvince(s);
      flyToProvince(provinceName);
    }
  };
  const openProvinceByCanon = (canon: string) => {
    const s = statByCanon.get(canon);
    if (s) {
      setProvince(s);
      flyToProvince(s.province);
    }
  };

  const loading = supabaseMapEnabled ? supabaseMapPending : live === undefined;
  const slowLoading = useSlowLoading(loading);
  const hasData = !!live && cities.length > 0;

  return (
    <main className="page-shell map-v2-stage">
      <div className="page-frame map-v2-shell mx-auto max-w-7xl">
        <header className="map-v2-header">
          <p className="eyebrow">01 / Sebaran Member</p>
          <h1 className="hero-display-md mt-2">Sebaran Member</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
            Lihat kota dan provinsi tempat komunitas PLP tumbuh. Data tetap hidup, peta tetap jadi
            rujukan.
          </p>
        </header>

        {loading ? (
          slowLoading ? (
            <div className="soft-card-empty mt-8 flex min-h-[40vh] flex-col items-center justify-center px-6 py-10 text-center">
              <MapPinned className="h-9 w-9 text-[var(--ink-muted)]" />
              <p className="mt-4 text-sm text-[var(--ink-secondary)]">
                Dataset peta belum kebaca dari staging.
              </p>
              <button
                type="button"
                onClick={() => window.location.reload()}
                className="mt-4 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
              >
                Refresh halaman
              </button>
            </div>
          ) : (
            <div className="mt-8 flex min-h-[40vh] items-center justify-center">
              <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
            </div>
          )
        ) : supabaseMapError ? (
          <div className="soft-card-empty mt-8 flex min-h-[40vh] flex-col items-center justify-center px-6 py-10 text-center">
            <MapPinned className="h-9 w-9 text-[var(--ink-muted)]" />
            <h2 className="mt-4 text-lg font-semibold text-[var(--ink)]">
              Live map data is unavailable
            </h2>
            <p className="mt-2 max-w-sm text-sm text-[var(--ink-secondary)]">
              The staging map could not verify its current Supabase census. Refresh to try again.
            </p>
            <button
              type="button"
              onClick={() => void refetchSupabaseMap()}
              className="mt-4 text-xs font-semibold text-[var(--ink-secondary)] underline-offset-2 hover:underline"
            >
              Refresh map data
            </button>
          </div>
        ) : !hasData ? (
          <div className="soft-card-empty mt-8 flex min-h-[50vh] flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-[24px] border border-[var(--line)] bg-[var(--surface)]">
              <MapPinned className="h-9 w-9 text-[var(--ink-muted)]" />
            </div>
            <h2 className="mt-7 text-2xl font-semibold tracking-tight text-[var(--ink)]">
              No live member data yet
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--ink-secondary)]">
              The community distribution map will appear here once a verified member has a canonical
              location.
            </p>
          </div>
        ) : (
          <div className="map-v2-content mt-8 space-y-8">
            <DatasetInfoCard
              name="Live member data"
              uploadedBy="Live"
              uploadedAt={live.generatedAt}
              generatedAt={live.generatedAt}
              sourceFingerprint={live.sourceFingerprint}
              live
              totalMembers={live.totalMembers}
            />

            <div className="map-v2-data-strip" aria-label="Ringkasan data peta">
              <div>
                <span>Member terverifikasi</span>
                <strong>{live.verifiedMemberCount}</strong>
              </div>
              <div>
                <span>Kota terpantau</span>
                <strong>{live.totalCities}</strong>
              </div>
              <div>
                <span>Provinsi terpantau</span>
                <strong>{live.totalProvinces}</strong>
              </div>
            </div>

            <ExecutiveSummary metrics={metrics} growth={growth} healthScore={health.score} />

            <CoverageAnalytics metrics={metrics} />

            {/* Map with mode toggle */}
            <section className="map-v2-map-stage space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--ink)]">Peta Sebaran</h2>
                <MapModeToggle mode={mode} onChange={setMode} />
              </div>
              <div className="h-[clamp(440px,66vh,750px)]">
                <Suspense
                  fallback={
                    <div className="soft-card-flat flex h-full items-center justify-center">
                      <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
                    </div>
                  }
                >
                  <DistributionMap
                    data={cities}
                    mode={mode}
                    membersByProvince={membersByProvince}
                    focusCity={focusCity}
                    onSelectCity={handleSelectCity}
                    onSelectProvince={openProvinceByCanon}
                  />
                </Suspense>
              </div>
              {/* Dynamic legend */}
              {mode === "markers" ? (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-muted)]">
                  {[
                    { color: "#22c55e", label: "1–10" },
                    { color: "#eab308", label: "11–25" },
                    { color: "#f97316", label: "26–50" },
                    { color: "#ef4444", label: "50+" },
                  ].map((i) => (
                    <span key={i.label} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-full"
                        style={{ backgroundColor: i.color }}
                      />
                      {i.label} members
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-muted)]">
                  {[...CHOROPLETH_SCALE].reverse().map((t) => (
                    <span key={t.label} className="inline-flex items-center gap-1.5">
                      <span
                        className="h-2.5 w-2.5 rounded-[3px]"
                        style={{ backgroundColor: t.color }}
                      />
                      {t.label} members
                    </span>
                  ))}
                  <span className="text-[var(--ink-muted)]">· click a province for details</span>
                </div>
              )}
            </section>

            <IntelligenceMetrics metrics={metrics} />

            <div className="grid grid-cols-1 gap-4 md:gap-5 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <RegionalLeaderboard
                  stats={stats}
                  growthByProvince={growth.perProvince}
                  hasPrevious={growth.hasPrevious}
                  onSelectProvince={openProvinceByName}
                />
              </div>
              <CommunityHealthCard health={health} />
            </div>

            <RegionComparison
              stats={stats}
              growthByProvince={growth.perProvince}
              hasPrevious={growth.hasPrevious}
            />

            <LegendTable data={cities} onSelectCity={handleSelectCity} />
          </div>
        )}
      </div>

      <RouteErrorBoundary label="Province Detail Panel">
        <ProvinceDetailPanel stat={province} cities={cities} onClose={() => setProvince(null)} />
      </RouteErrorBoundary>
      <RouteErrorBoundary label="Region Drawer">
        <RegionDrawer city={drawerCity} onClose={() => setDrawerCity(null)} />
      </RouteErrorBoundary>
    </main>
  );
}
