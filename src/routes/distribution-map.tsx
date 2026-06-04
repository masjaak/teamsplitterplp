import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { toast } from "sonner";
import { parseExcelFile } from "@/services/excelParser";
import { aggregateByCity, type CityData } from "@/services/locationAggregator";
import { aggregateByProvince, type ProvinceData } from "@/services/provinceAggregator";
import { resolveProvince } from "@/services/provinceResolver";
import { geocodeCity } from "@/services/geocodingService";
import { CoverageHero } from "@/components/distribution-map/CoverageHero";
import { StatsCards } from "@/components/distribution-map/StatsCards";
import { LegendTable } from "@/components/distribution-map/LegendTable";
import { CommunityInsights, type UploadInfo } from "@/components/distribution-map/CommunityInsights";
import { RegionDrawer } from "@/components/distribution-map/RegionDrawer";
import { EmptyState } from "@/components/distribution-map/EmptyState";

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
  const [cities, setCities] = useState<CityData[]>([]);
  const [provinces, setProvinces] = useState<ProvinceData[]>([]);
  const [uploadInfo, setUploadInfo] = useState<UploadInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [focusCity, setFocusCity] = useState<CityData | null>(null);
  const [drawerCity, setDrawerCity] = useState<CityData | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;
    setLoading(true);
    try {
      const raw = await parseExcelFile(file);
      // Infer province from city when missing/Unknown.
      const members = raw.map((m) => ({ ...m, province: resolveProvince(m.city, m.province) }));
      const aggregated = aggregateByCity(members);
      setCities(aggregated);
      setProvinces(aggregateByProvince(members));
      setUploadInfo({ fileName: file.name, totalMembers: members.length, uploadedAt: new Date() });
      toast.success(`Loaded ${members.length} members from ${aggregated.length} cities.`);
      void resolveMissing(aggregated);
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to read the Excel file.");
    } finally {
      setLoading(false);
    }
  };

  // Smart location resolution for cities missing static coordinates.
  const resolveMissing = async (list: CityData[]) => {
    const missing = list.filter((c) => !c.resolved);
    if (missing.length === 0) return;
    setGeocoding(true);
    for (const c of missing) {
      const coord = await geocodeCity(c.city, c.province);
      if (coord) {
        setCities((prev) =>
          prev.map((x) =>
            x.city === c.city ? { ...x, lat: coord[0], lng: coord[1], resolved: true } : x,
          ),
        );
      }
    }
    setGeocoding(false);
  };

  const handleSelectCity = (city: CityData) => {
    setFocusCity({ ...city });
    setDrawerCity(city);
  };

  // Fly to the strongest city within a region without opening the drawer.
  const handleSelectRegion = (province: string) => {
    const top = cities
      .filter((c) => c.province === province)
      .sort((a, b) => b.count - a.count)[0];
    if (top) setFocusCity({ ...top });
  };

  const hasData = cities.length > 0;
  const sortedCities = useMemo(() => [...cities].sort((a, b) => b.count - a.count), [cities]);
  const knownProvinces = useMemo(() => provinces.filter((p) => isKnown(p.province)), [provinces]);
  const totalMembers = useMemo(() => cities.reduce((s, c) => s + c.count, 0), [cities]);

  return (
    <main className="page-shell">
      <div className="page-frame mx-auto max-w-7xl">
        {/* Header */}
        <header className="flex flex-col gap-5 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="eyebrow">Team Splitter</p>
            <h1 className="hero-display-md mt-2">Member Distribution</h1>
            <p className="mt-3 max-w-xl text-base leading-relaxed text-[var(--ink-secondary)]">
              Visualize where community members are located across Indonesia.
            </p>
          </div>
          <div className="flex items-center gap-3">
            {geocoding && (
              <span className="inline-flex items-center gap-1.5 text-xs text-[var(--ink-muted)]">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Resolving locations...
              </span>
            )}
            {hasData && (
              <label className="soft-button-secondary cursor-pointer gap-2">
                <Upload className="h-4 w-4" />
                {loading ? "Processing..." : "Re-upload"}
                <input
                  type="file"
                  accept=".xlsx,.xls,.csv"
                  onChange={handleFile}
                  className="hidden"
                  disabled={loading}
                />
              </label>
            )}
          </div>
        </header>

        {!hasData ? (
          <div className="mt-8">
            <EmptyState loading={loading} onFile={handleFile} />
          </div>
        ) : (
          <div className="mt-8 space-y-8">
            {/* Coverage hero */}
            <CoverageHero
              totalMembers={totalMembers}
              totalCities={cities.length}
              totalProvinces={knownProvinces.length}
              uploadedAt={uploadInfo?.uploadedAt ?? null}
            />

            {/* Hero map — full width */}
            <div className="h-[clamp(440px,68vh,750px)]">
              <Suspense
                fallback={
                  <div className="soft-card-flat flex h-full items-center justify-center">
                    <Loader2 className="h-6 w-6 animate-spin text-[var(--ink-muted)]" />
                  </div>
                }
              >
                <DistributionMap
                  data={cities}
                  focusCity={focusCity}
                  onSelectCity={handleSelectCity}
                />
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

            {/* Supporting stats */}
            <StatsCards cities={sortedCities} provinces={knownProvinces} />

            {/* Community insights */}
            <CommunityInsights
              cities={sortedCities}
              provinces={knownProvinces}
              uploadInfo={uploadInfo}
              onSelectCity={handleSelectCity}
              onSelectRegion={handleSelectRegion}
            />

            {/* Full table */}
            <LegendTable data={cities} onSelectCity={handleSelectCity} />
          </div>
        )}
      </div>

      <RegionDrawer city={drawerCity} onClose={() => setDrawerCity(null)} />
    </main>
  );
}
