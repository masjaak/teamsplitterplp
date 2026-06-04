import { createFileRoute } from "@tanstack/react-router";
import { useState, lazy, Suspense } from "react";
import { Upload, MapPin } from "lucide-react";
import { parseExcelFile } from "@/services/excelParser";
import { aggregateByCity, type CityData } from "@/services/locationAggregator";
import { StatsCards } from "@/components/distribution-map/StatsCards";
import { LegendTable } from "@/components/distribution-map/LegendTable";

const DistributionMap = lazy(() =>
  import("@/components/distribution-map/DistributionMap").then((m) => ({
    default: m.DistributionMap,
  })),
);

export const Route = createFileRoute("/distribution-map")({
  head: () => ({
    meta: [
      { title: "Member Distribution Map — Pak Login Pak" },
      { name: "description", content: "Peta sebaran anggota komunitas Pak Login Pak." },
    ],
  }),
  component: DistributionMapPage,
});

function DistributionMapPage() {
  const [data, setData] = useState<CityData[]>([]);
  const [loading, setLoading] = useState(false);

  const handleFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setLoading(true);
    try {
      const members = await parseExcelFile(file);
      setData(aggregateByCity(members));
    } catch {
      alert("Gagal membaca file Excel.");
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#0f0f23] px-4 py-8 text-white md:px-8">
      <div className="mx-auto max-w-7xl space-y-6">
        {/* Header */}
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3">
            <MapPin className="h-6 w-6 text-emerald-400" />
            <h1 className="text-2xl font-bold">Member Distribution Map</h1>
          </div>
          <label className="inline-flex cursor-pointer items-center gap-2 rounded-lg bg-emerald-600 px-4 py-2.5 text-sm font-medium transition hover:bg-emerald-500">
            <Upload className="h-4 w-4" />
            {loading ? "Loading..." : "Upload Excel"}
            <input
              type="file"
              accept=".xlsx,.xls,.csv"
              onChange={handleFile}
              className="hidden"
              disabled={loading}
            />
          </label>
        </div>

        {data.length > 0 ? (
          <>
            <StatsCards data={data} />
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
              <div className="lg:col-span-2">
                <Suspense
                  fallback={
                    <div className="flex h-[500px] items-center justify-center rounded-xl border border-white/10 bg-white/5">
                      <p className="text-gray-400">Loading map...</p>
                    </div>
                  }
                >
                  <DistributionMap data={data} />
                </Suspense>
              </div>
              <div>
                <LegendTable data={data} />
              </div>
            </div>

            {/* Color legend */}
            <div className="flex flex-wrap gap-4 text-xs text-gray-400">
              {[
                { color: "#22c55e", label: "1-10" },
                { color: "#eab308", label: "11-20" },
                { color: "#f97316", label: "21-50" },
                { color: "#ef4444", label: "50+" },
              ].map((item) => (
                <span key={item.label} className="inline-flex items-center gap-1.5">
                  <span className="h-3 w-3 rounded-full" style={{ backgroundColor: item.color }} />
                  {item.label} members
                </span>
              ))}
            </div>
          </>
        ) : (
          <div className="flex h-[60vh] flex-col items-center justify-center gap-4 rounded-xl border border-dashed border-white/20 bg-white/5">
            <MapPin className="h-12 w-12 text-gray-600" />
            <p className="text-gray-400">Upload an Excel file to view member distribution</p>
            <p className="text-xs text-gray-600">Columns: Name, City, Province</p>
          </div>
        )}
      </div>
    </div>
  );
}
