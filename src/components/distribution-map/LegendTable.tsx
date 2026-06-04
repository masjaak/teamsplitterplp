import { useState } from "react";
import { ArrowUpDown } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";

interface LegendTableProps {
  data: CityData[];
}

type SortKey = "city" | "province" | "count";

export function LegendTable({ data }: LegendTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("count");
  const [asc, setAsc] = useState(false);

  const sorted = [...data].sort((a, b) => {
    const mul = asc ? 1 : -1;
    if (sortKey === "count") return (a.count - b.count) * mul;
    return a[sortKey].localeCompare(b[sortKey]) * mul;
  });

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setAsc(!asc);
    else {
      setSortKey(key);
      setAsc(key !== "count");
    }
  };

  return (
    <div className="overflow-hidden rounded-xl border border-white/10 bg-white/5 backdrop-blur-sm">
      <div className="max-h-[400px] overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 border-b border-white/10 bg-white/5">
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
            {sorted.map((row, i) => (
              <tr key={i} className="border-b border-white/5 hover:bg-white/5">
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
          </tbody>
        </table>
      </div>
    </div>
  );
}
