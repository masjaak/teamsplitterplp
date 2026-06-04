import { AnimatePresence, motion } from "framer-motion";
import { X } from "lucide-react";
import { type CityData, getMarkerColor } from "@/services/locationAggregator";

interface RegionDrawerProps {
  city: CityData | null;
  onClose: () => void;
}

export function RegionDrawer({ city, onClose }: RegionDrawerProps) {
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
                  {city.city}
                </h2>
                <p className="text-sm text-[var(--ink-secondary)]">{city.province}</p>
                <div className="mt-3 flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: getMarkerColor(city.count) }}
                  />
                  <span className="text-2xl font-semibold text-[var(--ink)]">{city.count}</span>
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
              <ul className="space-y-1">
                {city.members.map((name, i) => (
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
            </div>
          </motion.aside>
        </>
      )}
    </AnimatePresence>
  );
}
