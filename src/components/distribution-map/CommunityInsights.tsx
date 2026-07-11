import { Building2, Map, FileSpreadsheet } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";
import { type ProvinceData, getIntensity, INTENSITY_STYLE } from "@/services/provinceAggregator";
import { RegionalRanking } from "./RegionalRanking";
import { DataQuality } from "./DataQuality";

export interface UploadInfo {
  fileName: string;
  totalMembers: number;
  uploadedAt: Date;
}

interface CommunityInsightsProps {
  cities: CityData[];
  provinces: ProvinceData[];
  uploadInfo: UploadInfo | null;
  onSelectCity: (city: CityData) => void;
  onSelectRegion: (province: string) => void;
}

function PanelHeader({ icon, title }: { icon: React.ReactNode; title: string }) {
  return (
    <div className="mb-3 flex items-center gap-2 text-[var(--ink-muted)]">
      {icon}
      <span className="text-xs font-semibold tracking-wider uppercase">{title}</span>
    </div>
  );
}

function TopCities({
  cities,
  onSelectCity,
}: {
  cities: CityData[];
  onSelectCity: (city: CityData) => void;
}) {
  return (
    <div className="soft-card">
      <PanelHeader icon={<Building2 className="h-4 w-4" />} title="Top Cities" />
      <ul className="space-y-1">
        {cities.slice(0, 5).map((c, i) => (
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
                <span className="block truncate text-xs text-[var(--ink-muted)]">{c.province}</span>
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-md bg-black/[0.04] px-2 py-0.5 text-xs font-semibold text-[var(--ink-secondary)]">
                <span
                  className="h-2 w-2 rounded-full"
                  style={{ backgroundColor: getMarkerColor(c.count) }}
                />
                {c.count}
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TopProvinces({ provinces }: { provinces: ProvinceData[] }) {
  const max = provinces[0]?.count ?? 1;
  return (
    <div className="soft-card">
      <PanelHeader icon={<Map className="h-4 w-4" />} title="Top Provinces" />
      <ul className="space-y-2.5">
        {provinces.slice(0, 5).map((p) => (
          <li key={p.province}>
            <div className="mb-1 flex items-center justify-between text-sm">
              <span className="truncate text-[var(--ink)]">{p.province}</span>
              <span className="text-[var(--ink-muted)]">{p.count}</span>
            </div>
            <div className="h-1.5 overflow-hidden rounded-full bg-black/[0.06]">
              <div
                className="h-full rounded-full"
                style={{
                  width: `${(p.count / max) * 100}%`,
                  backgroundColor: INTENSITY_STYLE[getIntensity(p.count)].color,
                }}
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}

function RecentUpload({ uploadInfo }: { uploadInfo: UploadInfo | null }) {
  return (
    <div className="soft-card">
      <PanelHeader icon={<FileSpreadsheet className="h-4 w-4" />} title="Recent Upload" />
      {uploadInfo ? (
        <>
          <p
            className="truncate text-sm font-semibold text-[var(--ink)]"
            title={uploadInfo.fileName}
          >
            {uploadInfo.fileName}
          </p>
          <p className="mt-1 text-xs text-[var(--ink-muted)]">
            {uploadInfo.totalMembers.toLocaleString()} members ·{" "}
            {uploadInfo.uploadedAt.toLocaleString("en-GB", {
              day: "2-digit",
              month: "short",
              hour: "2-digit",
              minute: "2-digit",
              timeZone: "Asia/Jakarta",
            })}{" "}
            WIB
          </p>
        </>
      ) : (
        <p className="text-sm text-[var(--ink-muted)]">No upload yet.</p>
      )}
    </div>
  );
}

export function CommunityInsights({
  cities,
  provinces,
  uploadInfo,
  onSelectCity,
  onSelectRegion,
}: CommunityInsightsProps) {
  return (
    <section>
      <h2 className="hero-display-md">Community Insights</h2>
      <div className="mt-5 grid grid-cols-1 gap-4 md:grid-cols-2 md:gap-5">
        <RegionalRanking provinces={provinces} onSelectRegion={onSelectRegion} />
        <TopCities cities={cities} onSelectCity={onSelectCity} />
        <TopProvinces provinces={provinces} />
        <DataQuality cities={cities} />
        <RecentUpload uploadInfo={uploadInfo} />
      </div>
    </section>
  );
}
