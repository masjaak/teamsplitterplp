import { Building2, Crown, Map, FileSpreadsheet } from "lucide-react";
import type { CityData } from "@/services/locationAggregator";
import { type ProvinceData, getIntensity, INTENSITY_STYLE } from "@/services/provinceAggregator";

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

function Panel({
  title,
  icon,
  children,
}: {
  title: string;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <div className="soft-card">
      <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
        {icon}
        <span className="text-xs font-semibold tracking-wider uppercase">{title}</span>
      </div>
      {children}
    </div>
  );
}

export function DashboardSidebar({
  cities,
  provinces,
  uploadInfo,
  onSelectCity,
}: DashboardSidebarProps) {
  const topCities = cities.slice(0, 5);
  const topProvinces = provinces.slice(0, 5);
  const strongest = provinces[0];
  const maxProvince = strongest?.count ?? 1;

  return (
    <div className="flex flex-col gap-4 md:gap-5">
      {/* Strongest Region */}
      {strongest && (
        <Panel title="Strongest Region" icon={<Crown className="h-4 w-4" />}>
          <p className="text-xl font-semibold text-[var(--ink)]">{strongest.province}</p>
          <p className="text-sm text-[var(--ink-secondary)]">{strongest.count} members</p>
          <p className="mt-2 text-xs text-[var(--ink-muted)]">
            {INTENSITY_STYLE[getIntensity(strongest.count)].label} concentration
          </p>
        </Panel>
      )}

      {/* Top Cities */}
      <Panel title="Top Cities" icon={<Building2 className="h-4 w-4" />}>
        <ul className="space-y-1">
          {topCities.map((c, i) => (
            <li key={c.city}>
              <button
                onClick={() => onSelectCity(c)}
                className="flex w-full items-center gap-3 rounded-[12px] px-2 py-1.5 text-left transition-colors hover:bg-[var(--surface-frame)]"
              >
                <span className="w-5 text-sm font-semibold text-[var(--ink-muted)]">#{i + 1}</span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold text-[var(--ink)] capitalize">
                    {c.city}
                  </span>
                  <span className="block truncate text-xs text-[var(--ink-muted)]">
                    {c.province}
                  </span>
                </span>
                <span className="rounded-md bg-black/[0.04] px-2 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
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
                <span className="truncate text-[var(--ink)]">{p.province}</span>
                <span className="text-[var(--ink-muted)]">{p.count}</span>
              </div>
              <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
                <div
                  className="h-full rounded-full bg-[var(--ink)]/80"
                  style={{ width: `${(p.count / maxProvince) * 100}%` }}
                />
              </div>
            </li>
          ))}
        </ul>
      </Panel>

      {/* Recent Upload Info */}
      {uploadInfo && (
        <Panel title="Recent Upload" icon={<FileSpreadsheet className="h-4 w-4" />}>
          <p className="truncate text-sm font-semibold text-[var(--ink)]" title={uploadInfo.fileName}>
            {uploadInfo.fileName}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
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
