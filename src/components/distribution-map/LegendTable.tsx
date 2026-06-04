import { useMemo, useState } from "react";
import { ArrowUpDown, Download, Search } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";

interface LegendTableProps {
  data: CityData[];
  onSelectCity?: (city: CityData) => void;
}

type SortKey = "city" | "province" | "count";

export function LegendTable({ data, onSelectCity }: LegendTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("count");
  const [asc, setAsc] = useState(false);
  const [search, setSearch] = useState("");
  const [province, setProvince] = useState("all");

  const provinces = useMemo(
    () => [...new Set(data.map((d) => d.province))].sort(),
    [data],
  );

  const rows = useMemo(() => {
    const q = search.toLowerCase().trim();
    const filtered = data.filter(
      (d) =>
        (province === "all" || d.province === province) &&
        (!q || d.city.toLowerCase().includes(q)),
    );
    return filtered.sort((a, b) => {
      const mul = asc ? 1 : -1;
      if (sortKey === "count") return (a.count - b.count) * mul;
      return a[sortKey].localeCompare(b[sortKey]) * mul;
    });
  }, [data, search, province, sortKey, asc]);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setAsc(!asc);
    else {
      setSortKey(key);
      setAsc(key !== "count");
    }
  };

  const exportCSV = () => {
    const header = "City,Province,Members\n";
    const body = rows
      .map((r) => `"${r.city}","${r.province}",${r.count}`)
      .join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "member-distribution.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-white/[0.04] backdrop-blur-sm">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-white/10 p-4">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-gray-500" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search city..."
            className="w-full rounded-lg border border-white/10 bg-white/5 py-2 pr-3 pl-9 text-sm text-white placeholder:text-gray-500 focus:border-emerald-500/50 focus:outline-none"
          />
        </div>
        <select
          value={province}
          onChange={(e) => setProvince(e.target.value)}
          className="rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-white focus:border-emerald-500/50 focus:outline-none"
        >
          <option value="all" className="bg-[#0f0f23]">
            All provinces
          </option>
          {provinces.map((p) => (
            <option key={p} value={p} className="bg-[#0f0f23]">
              {p}
            </option>
          ))}
        </select>
        <button
          onClick={exportCSV}
          className="inline-flex items-center gap-2 rounded-lg border border-white/10 bg-white/5 px-3 py-2 text-sm text-gray-300 transition hover:bg-white/10"
        >
          <Download className="h-4 w-4" />
          Export
        </button>
      </div>

      <div className="max-h-[360px] overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 border-b border-white/10 bg-[#12122b]/90 backdrop-blur">
            <tr>
              {(["city", "province", "count"] as SortKey[]).map((key) => (
                <th
                  key={key}
                  onClick={() => toggleSort(key)}
                  className="cursor-pointer px-4 py-3 font-medium text-gray-400 select-none hover:text-white"
                >
                  <span className="inline-flex items-center gap-1 capitalize">
                    {key === "count" ? "Members" : key}
                    <ArrowUpDown className="h-3 w-3" />
                  </span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => (
              <tr
                key={`${row.city}-${i}`}
                onClick={() => onSelectCity?.(row)}
                className="cursor-pointer border-b border-white/5 transition hover:bg-white/5"
              >
                <td className="px-4 py-2.5 capitalize text-white">{row.city}</td>
                <td className="px-4 py-2.5 text-gray-400">{row.province}</td>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-2">
                    <span
                      className="h-2.5 w-2.5 rounded-full"
                      style={{ backgroundColor: getMarkerColor(row.count) }}
                    />
                    <span className="font-medium text-white">{row.count}</span>
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-gray-500">
                  No cities match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
