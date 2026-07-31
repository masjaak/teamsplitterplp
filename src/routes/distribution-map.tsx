import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { Loader2, MapPinned } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import {
  type CityData,
  aggregateByCity,
  rebucketCitiesByCanonicalKey,
} from "@/services/locationAggregator";
import { aggregateByProvince } from "@/services/provinceAggregator";
import { resolveProvince } from "@/services/provinceResolver";
import { rowToSnapshot, type SnapshotRow, type SnapshotData } from "@/lib/distribution-snapshots";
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

const DistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

export const Route = createFileRoute("/distribution-map")({
  head: () => ({
    meta: [
      { title: "Member Distribution — Team Splitter" },
      { name: "description", content: "Community intelligence across Indonesia." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const row = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    | SnapshotRow
    | null
    | undefined;
  const allRows = useQuery(anyApi.distributionSnapshots.listAll, {}) as
    | SnapshotRow[]
    | null
    | undefined;

  const snapshot = useMemo(() => (row ? rowToSnapshot(row) : null), [row]);
  // Public snapshots expose aggregate `data` only. Admin snapshots may
  // include raw `members`, but this public route intentionally renders
  // from the cached aggregate blob when members are absent.
  const liveData = useMemo<SnapshotData | null>(() => {
    if (!snapshot) return null;
    if (snapshot.members && snapshot.members.length > 0) {
      // Defensive compatibility for admin-shaped rows in tests/local
      // tooling. Public Convex queries strip raw members before this
      // route receives them.
      const normalised = snapshot.members.map((m) => ({
        ...m,
        province: resolveProvince(m.city, m.province),
      }));
      const cities = aggregateByCity(normalised);
      const cachedByName = new Map(
        snapshot.data.cities.map((c) => [c.city.toLowerCase(), c]),
      );
      for (const c of cities) {
        const cached = cachedByName.get(c.city.toLowerCase());
        if (cached && (!c.resolved || c.approx) && cached.resolved) {
          c.lat = cached.lat;
          c.lng = cached.lng;
          c.resolved = true;
          c.approx = false;
        }
      }
      const provinces = aggregateByProvince(normalised);
      return { cities, provinces };
    }
    // LEGACY snapshot path: no raw members stored. We can still
    // collapse buckets that resolve to the same canonical key
    // (Tangsel + Tangerang Selafan + Tangerang Selatan → one), so
    // alias improvements reach old data without forcing a re-upload.
    // Provinces are kept from the cached blob — re-deriving them
    // from cities alone would lose the unresolved-province row.
    const cities = rebucketCitiesByCanonicalKey(snapshot.data.cities);
    return { cities, provinces: snapshot.data.provinces };
  }, [snapshot]);
  const previousData = useMemo<SnapshotData | null>(() => {
    if (!allRows) return null;
    const archived = allRows.filter((r) => r.status !== "active");
    return archived.length ? rowToSnapshot(archived[0]).data : null;
  }, [allRows]);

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

  const loading = row === undefined;
  const slowLoading = useSlowLoading(loading);
  const hasData = !!snapshot && cities.length > 0;

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-7xl">
        <header>
          <p className="eyebrow">Team Splitter</p>
          <h1 className="hero-display-md mt-2">Member Distribution</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
            Community intelligence — where members are, which regions lead, and how they grow.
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
        ) : !hasData ? (
          <div className="soft-card-empty mt-8 flex min-h-[50vh] flex-col items-center justify-center px-6 py-16 text-center">
            <div className="flex h-20 w-20 items-center justify-center rounded-[24px] border border-[var(--line)] bg-[var(--surface)]">
              <MapPinned className="h-9 w-9 text-[var(--ink-muted)]" />
            </div>
            <h2 className="mt-7 text-2xl font-semibold tracking-tight text-[var(--ink)]">
              No published dataset yet
            </h2>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-[var(--ink-secondary)]">
              The community distribution map will appear here once an admin publishes a dataset.
            </p>
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            <DatasetInfoCard
              name={snapshot.name}
              uploadedBy={snapshot.uploadedBy}
              uploadedAt={snapshot.uploadedAt}
              generatedAt={snapshot.generatedAt}
              publishedAt={snapshot.publishedAt}
              freshnessStatus={snapshot.freshnessStatus}
              totalMembers={snapshot.totalMembers}
            />

            <ExecutiveSummary metrics={metrics} growth={growth} healthScore={health.score} />

            <CoverageAnalytics metrics={metrics} />

            {/* Map with mode toggle */}
            <section className="space-y-3">
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold text-[var(--ink)]">Distribution Map</h2>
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
                      <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: i.color }} />
                      {i.label} members
                    </span>
                  ))}
                </div>
              ) : (
                <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-muted)]">
                  {[...CHOROPLETH_SCALE].reverse().map((t) => (
                    <span key={t.label} className="inline-flex items-center gap-1.5">
                      <span className="h-2.5 w-2.5 rounded-[3px]" style={{ backgroundColor: t.color }} />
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
        <RegionDrawer city={drawerCity} datasetId={row?._id} onClose={() => setDrawerCity(null)} />
      </RouteErrorBoundary>
    </main>
  );
}
