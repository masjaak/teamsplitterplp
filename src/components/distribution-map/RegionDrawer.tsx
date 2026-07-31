import { AnimatePresence, motion } from "framer-motion";
import { X, Loader2 } from "lucide-react";
import { useQuery } from "convex/react";
import { anyApi } from "convex/server";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";

interface RegionDrawerProps {
  city: CityData | null;
  datasetId?: string;
  onClose: () => void;
}

export function RegionDrawer({ city, datasetId, onClose }: RegionDrawerProps) {
  const cityKey =
    city && typeof city.city === "string" && city.city.trim().length > 0
      ? city.city.trim()
      : null;

  const queryResult = useQuery(
    anyApi.distributionSnapshots.getCityMembers,
    cityKey ? { cityKey, datasetId: datasetId as any } : "skip",
  ) as
    | {
        city: string;
        province: string;
        aggregateCount: number;
        members: string[];
        visibleMemberCount: number;
        unresolvedMemberCount: number;
        consistencyStatus: string;
      }
    | null
    | undefined;

  const displayMembers =
    queryResult && queryResult.members.length > 0
      ? queryResult.members
      : city?.members ?? [];
  const totalCount = queryResult?.aggregateCount ?? city?.count ?? 0;
  const unresolvedCount = queryResult?.unresolvedMemberCount ?? 0;
  const status = queryResult?.consistencyStatus;
  const isLoading = city !== null && queryResult === undefined;

  return (
    <AnimatePresence>
      {city && (
        <>
          <motion.div
            initial={{ opacity: 0 }}
            animate={{ opacity: 1 }}
            exit={{ opacity: 0 }}
            onClick={onClose}
            className="fixed inset-0 z-[1000] bg-black/20"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed top-0 right-0 z-[1001] flex h-full w-[88vw] max-w-md flex-col border-l border-[var(--line)] bg-[var(--surface)] shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-[var(--line)] p-6">
              <div>
                <h2 className="text-2xl font-semibold tracking-tight text-[var(--ink)] capitalize">
                  {queryResult?.city || city.city}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">
                  {queryResult?.province !== "Unknown" ? queryResult?.province : city.province}
                </p>
                <div className="mt-3 flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: getMarkerColor(totalCount) }}
                  />
                  <span className="text-2xl font-semibold text-[var(--ink)]">{totalCount}</span>
                  <span className="text-sm text-[var(--ink-muted)]">members</span>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-[10px] p-1.5 text-[var(--ink-muted)] transition-colors hover:bg-[var(--surface-frame)] hover:text-[var(--ink)]"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-6">
              <p className="mb-3 text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
                Member list
              </p>
              {isLoading ? (
                <div className="flex items-center justify-center py-8 text-[var(--ink-muted)]">
                  <Loader2 className="h-5 w-5 animate-spin" />
                </div>
              ) : displayMembers.length > 0 ? (
                <>
                  {unresolvedCount > 0 && (
                    <p className="mb-2 text-xs text-[var(--ink-muted)]">
                      {displayMembers.length} member terlihat. {unresolvedCount} member belum memiliki identitas tampilan yang valid.
                    </p>
                  )}
                  <ul className="space-y-1">
                    {displayMembers.map((name, i) => (
                      <li
                        key={`${name}-${i}`}
                        className="flex items-center gap-3 rounded-[12px] px-3 py-2 text-sm text-[var(--ink-secondary)] odd:bg-black/[0.02]"
                      >
                        <span className="flex h-6 w-6 items-center justify-center rounded-full bg-black/[0.05] text-xs text-[var(--ink-muted)]">
                          {i + 1}
                        </span>
                        {name}
                      </li>
                    ))}
                  </ul>
                </>
              ) : totalCount > 0 || status === "legacy_unavailable" ? (
                <p className="text-sm text-[var(--ink-muted)]">
                  Daftar member tidak tersedia untuk snapshot lama ini.
                </p>
              ) : (
                <p className="text-sm text-[var(--ink-muted)]">
                  Belum ada member terpetakan di kota ini.
                </p>
              )}
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
