import { motion } from "framer-motion";
import { Building2, Crown, Map, FileSpreadsheet } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";
import {
  type ProvinceData,
  getIntensity,
  INTENSITY_STYLE,
} from "@/services/provinceAggregator";

export interface UploadInfo {
  fileName: string;
  totalMembers: number;
  uploadedAt: Date;
}

interface DashboardSidebarProps {
  cities: CityData[];
  provinces: ProvinceData[];
  uploadInfo: UploadInfo | null;
  onSelectCity: (city: CityData) => void;
}

function Panel({ title, icon, children }: { title: string; icon: React.ReactNode; children: React.ReactNode }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[0.04] p-4 backdrop-blur-sm">
      <div className="mb-3 flex items-center gap-2 text-xs font-medium tracking-wide text-gray-400 uppercase">
        {icon}
        {title}
      </div>
      {children}
    </div>
  );
}

export function DashboardSidebar({ cities, provinces, uploadInfo, onSelectCity }: DashboardSidebarProps) {
  const topCities = cities.slice(0, 5);
  const topProvinces = provinces.slice(0, 5);
  const strongest = provinces[0];
  const maxProvince = strongest?.count ?? 1;

  return (
    <div className="flex flex-col gap-4">
      {/* Strongest Region */}
      {strongest && (
        <motion.div
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          className="relative overflow-hidden rounded-2xl border border-white/10 p-5"
          style={{
            background: `linear-gradient(135deg, ${INTENSITY_STYLE[getIntensity(strongest.count)].color}22, transparent)`,
          }}
        >
          <div className="mb-2 flex items-center gap-2 text-xs font-medium tracking-wide text-gray-300 uppercase">
            <Crown className="h-4 w-4 text-amber-400" />
            Strongest Region
          </div>
          <p className="text-xl font-semibold text-white">{strongest.province}</p>
          <p className="text-sm text-gray-300">{strongest.count} members</p>
          <span
            className="mt-3 inline-block rounded-full px-2.5 py-0.5 text-xs font-medium text-white"
            style={{ backgroundColor: INTENSITY_STYLE[getIntensity(strongest.count)].color + "33" }}
          >
            {INTENSITY_STYLE[getIntensity(strongest.count)].label} intensity
          </span>
        </motion.div>
      )}

      {/* Top Cities */}
      <Panel title="Top Cities" icon={<Building2 className="h-4 w-4" />}>
        <ul className="space-y-1.5">
          {topCities.map((c, i) => (
            <li key={c.city}>
              <button
                onClick={() => onSelectCity(c)}
                className="flex w-full items-center gap-3 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/5"
              >
                <span className="w-5 text-sm font-semibold text-gray-500">#{i + 1}</span>
                <span className="flex-1">
                  <span className="block text-sm font-medium text-white capitalize">{c.city}</span>
                  <span className="block text-xs text-gray-500">{c.province}</span>
                </span>
                <span
                  className="rounded-md px-2 py-0.5 text-xs font-semibold text-white"
                  style={{ backgroundColor: getMarkerColor(c.count) + "33" }}
                >
                  {c.count}
                </span>
              </button>
            </li>
          ))}
        </ul>
      </Panel>

      {/* Top Provinces */}
      <Panel title="Top Provinces" icon={<Map className="h-4 w-4" />}>
        <ul className="space-y-2.5">
          {topProvinces.map((p) => (
            <li key={p.province}>
              <div className="mb-1 flex items-center justify-between text-sm">
                <span className="text-white">{p.province}</span>
                <span className="text-gray-400">{p.count}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-white/10">
                <div
                  className="h-full rounded-full"
                  style={{
                    width: `${(p.count / maxProvince) * 100}%`,
                    backgroundColor: INTENSITY_STYLE[getIntensity(p.count)].color,
                  }}
                />
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      {/* Recent Upload Info */}
      {uploadInfo && (
        <Panel title="Recent Upload" icon={<FileSpreadsheet className="h-4 w-4" />}>
          <p className="truncate text-sm font-medium text-white" title={uploadInfo.fileName}>
            {uploadInfo.fileName}
          </p>
          <p className="mt-1 text-xs text-gray-500">
            {uploadInfo.totalMembers.toLocaleString()} members ·{" "}
            {uploadInfo.uploadedAt.toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
            })}
          </p>
        </Panel>
      )}
    </div>
  );
}
