import { createFileRoute } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { Loader2, Upload } from "lucide-react";
import { parseExcelFile } from "@/services/excelParser";
import { aggregateByCity, type CityData } from "@/services/locationAggregator";
import { aggregateByProvince } from "@/services/provinceAggregator";
import { geocodeCity } from "@/services/geocodingService";
import { StatsCards } from "@/components/distribution-map/StatsCards";
import { LegendTable } from "@/components/distribution-map/LegendTable";
import {
  DashboardSidebar,
  type UploadInfo,
} from "@/components/distribution-map/DashboardSidebar";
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
      { title: "Team Splitter — Member Distribution" },
      { name: "description", content: "Member distribution across Indonesia." },
    ],
  }),
  component: DashboardPage,
});

function DashboardPage() {
  const [cities, setCities] = useState<CityData[]>([]);
  const [provinces, setProvinces] = useState<ReturnType<typeof aggregateByProvince>>([]);
  const [uploadInfo, setUploadInfo] = useState<UploadInfo | null>(null);
  const [loading, setLoading] = useState(false);
  const [geocoding, setGeocoding] = useState(false);
  const [focusCity, setFocusCity] = useState<CityData | null>(null);
  const [drawerCity, setDrawerCity] = useState<CityData | null>(null);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const members = await parseExcelFile(file);
      const aggregated = aggregateByCity(members);
      setCities(aggregated);
      setProvinces(aggregateByProvince(members));
      setUploadInfo({
        fileName: file.name,
        totalMembers: members.length,
        uploadedAt: new Date(),
      });
      void resolveMissing(aggregated);
    } catch {
      alert("Failed to read the Excel file. Please check the format.");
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

  const hasData = cities.length > 0;
  const sortedCities = useMemo(() => [...cities].sort((a, b) => b.count - a.count), [cities]);

  return (
    <div className="min-h-screen bg-[#0b0b1a] text-white">
      <div className="mx-auto max-w-[1600px] px-4 py-6 md:px-8">
        {/* Header */}
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Team Splitter</h1>
            <p className="text-sm text-gray-400">Member Distribution Across Indonesia</p>
          </div>
          <div className="flex items-center gap-3">
            {geocoding && (
              <span className="inline-flex items-center gap-1.5 text-xs text-gray-400">
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                Resolving locations...
              </span>
            )}
            {hasData && (
              <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-4 py-2.5 text-sm font-medium transition hover:bg-white/10">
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
          <EmptyState loading={loading} onFile={handleFile} />
        ) : (
          <div className="space-y-6">
            <StatsCards cities={sortedCities} provinces={provinces} />

            {/* Map + Sidebar */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-4">
              <div className="lg:col-span-3">
                <div className="h-[clamp(440px,calc(100vh-340px),760px)]">
                  <Suspense
                    fallback={
                      <div className="flex h-full items-center justify-center rounded-2xl border border-white/10 bg-white/[0.04]">
                        <Loader2 className="h-6 w-6 animate-spin text-gray-500" />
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
              </div>
              <div className="lg:col-span-1">
                <DashboardSidebar
                  cities={sortedCities}
                  provinces={provinces}
                  uploadInfo={uploadInfo}
                  onSelectCity={handleSelectCity}
                />
              </div>
            </div>

            {/* Color legend + table */}
            <div className="flex flex-wrap gap-4 text-xs text-gray-400">
              {[
                { color: "#22c55e", label: "1–10 members" },
                { color: "#eab308", label: "11–25 members" },
                { color: "#f97316", label: "26–50 members" },
                { color: "#ef4444", label: "50+ members" },
              ].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label}
                </span>
              ))}
            </div>

            <LegendTable data={cities} onSelectCity={handleSelectCity} />
          </div>
        )}
      </div>

      <RegionDrawer city={drawerCity} onClose={() => setDrawerCity(null)} />
    </div>
  );
}
