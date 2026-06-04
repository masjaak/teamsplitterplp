import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { Loader2, MapPinned } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { type CityData } from "@/services/locationAggregator";
import { rowToSnapshot, type SnapshotRow } from "@/lib/distribution-snapshots";
import { CoverageHero } from "@/components/distribution-map/CoverageHero";
import { DatasetInfoCard } from "@/components/distribution-map/DatasetInfoCard";
import { StatsCards } from "@/components/distribution-map/StatsCards";
import { LegendTable } from "@/components/distribution-map/LegendTable";
import { CommunityInsights } from "@/components/distribution-map/CommunityInsights";
import { RegionDrawer } from "@/components/distribution-map/RegionDrawer";

const DistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

export const Route = createFileRoute("/distribution-map")({
  head: () => ({
    meta: [
      { title: "Member Distribution — Team Splitter" },
      { name: "description", content: "Member distribution across Indonesia." },
    ],
  }),
  component: DashboardPage,
});

const isKnown = (p: string) => !!p && p.toLowerCase() !== "unknown";

function DashboardPage() {
  const row = useQuery(anyApi.distributionSnapshots.getActive, {}) as
    | SnapshotRow
    | null
    | undefined;
  const snapshot = useMemo(() => (row ? rowToSnapshot(row) : null), [row]);

  const [focusCity, setFocusCity] = useState<CityData | null>(null);
  const [drawerCity, setDrawerCity] = useState<CityData | null>(null);

  const cities = snapshot?.data.cities ?? [];
  const provinces = snapshot?.data.provinces ?? [];
  const sortedCities = useMemo(() => [...cities].sort((a, b) => b.count - a.count), [cities]);
  const knownProvinces = useMemo(() => provinces.filter((p) => isKnown(p.province)), [provinces]);
  const totalMembers = useMemo(() => cities.reduce((s, c) => s + c.count, 0), [cities]);

  const handleSelectCity = (city: CityData) => {
    setFocusCity({ ...city });
    setDrawerCity(city);
  };
  const handleSelectRegion = (province: string) => {
    const top = cities.filter((c) => c.province === province).sort((a, b) => b.count - a.count)[0];
    if (top) setFocusCity({ ...top });
  };

  const loading = row === undefined;
  const hasData = !!snapshot && cities.length > 0;

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-7xl">
        <header>
          <p className="eyebrow">Team Splitter</p>
          <h1 className="hero-display-md mt-2">Member Distribution</h1>
          <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
            Visualize where community members are located across Indonesia.
          </p>
        </header>

        {loading ? (
          <div className="mt-8 flex min-h-[40vh] items-center justify-center">
            <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
          </div>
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
              totalMembers={snapshot.totalMembers}
            />

            <CoverageHero
              totalMembers={totalMembers}
              totalCities={cities.length}
              totalProvinces={knownProvinces.length}
              uploadedAt={new Date(snapshot.uploadedAt)}
            />

            {/* Hero map */}
            <div className="h-[clamp(440px,68vh,750px)]">
              <Suspense
                fallback={
                  <div className="soft-card-flat flex h-full items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
                  </div>
                }
              >
                <DistributionMap data={cities} focusCity={focusCity} onSelectCity={handleSelectCity} />
              </Suspense>
            </div>

            {/* Color legend */}
            <div className="flex flex-wrap gap-x-5 gap-y-2 text-xs text-[var(--ink-muted)]">
              {[
                { color: "#22c55e", label: "1–10 members" },
                { color: "#eab308", label: "11–25 members" },
                { color: "#f97316", label: "26–50 members" },
                { color: "#ef4444", label: "50+ members" },
              ].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span className="h-2.5 w-2.5 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>

            <StatsCards cities={sortedCities} provinces={knownProvinces} />

            <CommunityInsights
              cities={sortedCities}
              provinces={knownProvinces}
              uploadInfo={{
                fileName: snapshot.name,
                totalMembers: snapshot.totalMembers,
                uploadedAt: new Date(snapshot.uploadedAt),
              }}
              onSelectCity={handleSelectCity}
              onSelectRegion={handleSelectRegion}
            />

            <LegendTable data={cities} onSelectCity={handleSelectCity} />
          </div>
        )}
      </div>

      <RegionDrawer city={drawerCity} onClose={() => setDrawerCity(null)} />
    </main>
  );
}
