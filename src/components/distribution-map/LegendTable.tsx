import { useEffect, useMemo, useState } from "react";
import { ArrowUpDown, ChevronLeft, ChevronRight, Download, Search } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";

interface LegendTableProps {
  data: CityData[];
  onSelectCity?: (city: CityData) => void;
}

type SortKey = "city" | "province" | "count";

const PAGE_SIZE = 10;

export function LegendTable({ data, onSelectCity }: LegendTableProps) {
  const [sortKey, setSortKey] = useState<SortKey>("count");
  const [asc, setAsc] = useState(false);
  const [search, setSearch] = useState("");
  const [province, setProvince] = useState("all");
  const [page, setPage] = useState(0);

  const provinces = useMemo(() => [...new Set(data.map((d) => d.province))].sort(), [data]);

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

  useEffect(() => setPage(0), [search, province, sortKey, asc, data]);

  const pageCount = Math.max(1, Math.ceil(rows.length / PAGE_SIZE));
  const current = Math.min(page, pageCount - 1);
  const pageRows = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);

  const toggleSort = (key: SortKey) => {
    if (sortKey === key) setAsc(!asc);
    else {
      setSortKey(key);
      setAsc(key !== "count");
    }
  };

  const exportCSV = () => {
    const header = "City,Province,Members\n";
    const body = rows.map((r) => `"${r.city}","${r.province}",${r.count}`).join("\n");
    const blob = new Blob([header + body], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "member-distribution.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  const inputCls =
    "rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] text-sm text-[var(--ink)] focus:border-[var(--action)] focus:outline-none";

  return (
    <div className="soft-card-flat">
      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3 border-b border-[var(--line)] p-4">
        <div className="relative min-w-[180px] flex-1">
          <Search className="absolute top-1/2 left-3 h-4 w-4 -translate-y-1/2 text-[var(--ink-muted)]" />
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search city..."
            className={`${inputCls} w-full py-2 pr-3 pl-9 placeholder:text-[var(--ink-muted)]`}
          />
        </div>
        <SoftSelect
          value={province}
          onValueChange={setProvince}
          size="sm"
          className="min-w-[150px]"
        >
          <SoftSelectItem value="all">All provinces</SoftSelectItem>
          {provinces.map((p) => (
            <SoftSelectItem key={p} value={p}>
              {p}
            </SoftSelectItem>
          ))}
        </SoftSelect>
        <button onClick={exportCSV} className="soft-button-secondary gap-2">
          <Download className="h-4 w-4" />
          Export
        </button>
      </div>

      <div className="max-h-[360px] overflow-y-auto">
        <table className="w-full text-left text-sm">
          <thead className="sticky top-0 border-b border-[var(--line)] bg-[var(--surface)]">
            <tr>
              {(["city", "province", "count"] as SortKey[]).map((key) => (
                <th
                  key={key}
                  onClick={() => toggleSort(key)}
                  className="cursor-pointer px-4 py-3 font-medium text-[var(--ink-muted)] select-none hover:text-[var(--ink)]"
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
            {pageRows.map((row, i) => (
              <tr
                key={`${row.city}-${i}`}
                onClick={() => onSelectCity?.(row)}
                className="cursor-pointer border-b border-[var(--line)] transition-colors odd:bg-black/[0.015] hover:bg-[var(--surface-frame)]"
              >
                <td className="px-4 py-2.5 font-medium text-[var(--ink)] capitalize">{row.city}</td>
                <td className="px-4 py-2.5 text-[var(--ink-secondary)]">{row.province}</td>
                <td className="px-4 py-2.5">
                  <span className="inline-flex items-center gap-1.5 rounded-md bg-black/[0.04] px-2 py-0.5 font-semibold text-[var(--ink)]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: getMarkerColor(row.count) }}
                    />
                    {row.count}
                  </span>
                </td>
              </tr>
            ))}
            {rows.length === 0 && (
              <tr>
                <td colSpan={3} className="px-4 py-8 text-center text-sm text-[var(--ink-muted)]">
                  No cities match your filters.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {rows.length > 0 && (
        <div className="flex items-center justify-between border-t border-[var(--line)] px-4 py-3 text-xs text-[var(--ink-muted)]">
          <span>
            {current * PAGE_SIZE + 1}–{Math.min((current + 1) * PAGE_SIZE, rows.length)} of{" "}
            {rows.length}
          </span>
          <div className="flex items-center gap-1">
            <button
              onClick={() => setPage((p) => Math.max(0, p - 1))}
              disabled={current === 0}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--line-strong)] text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-40"
              aria-label="Previous page"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <span className="px-1">
              {current + 1} / {pageCount}
            </span>
            <button
              onClick={() => setPage((p) => Math.min(pageCount - 1, p + 1))}
              disabled={current >= pageCount - 1}
              className="inline-flex h-8 w-8 items-center justify-center rounded-[10px] border border-[var(--line-strong)] text-[var(--ink)] transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-40"
              aria-label="Next page"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
