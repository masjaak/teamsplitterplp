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
            className="fixed inset-0 z-[1000] bg-black/50 backdrop-blur-sm"
          />
          <motion.aside
            initial={{ x: "100%" }}
            animate={{ x: 0 }}
            exit={{ x: "100%" }}
            transition={{ type: "spring", damping: 30, stiffness: 300 }}
            className="fixed top-0 right-0 z-[1001] flex h-full w-[88vw] max-w-md flex-col border-l border-white/10 bg-[#0f0f23] shadow-2xl"
          >
            <div className="flex items-start justify-between border-b border-white/10 p-5">
              <div>
                <h2 className="text-xl font-semibold text-white capitalize">{city.city}</h2>
                <p className="text-sm text-gray-400">{city.province}</p>
                <div className="mt-3 flex items-center gap-2">
                  <span
                    className="h-3 w-3 rounded-full"
                    style={{ backgroundColor: getMarkerColor(city.count) }}
                  />
                  <span className="text-2xl font-bold text-white">{city.count}</span>
                  <span className="text-sm text-gray-400">members</span>
                </div>
              </div>
              <button
                onClick={onClose}
                className="rounded-lg p-1.5 text-gray-400 transition hover:bg-white/10 hover:text-white"
                aria-label="Close"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto p-5">
              <p className="mb-3 text-xs font-medium tracking-wide text-gray-500 uppercase">
                Member list
              </p>
              <ul className="space-y-1">
                {city.members.map((name, i) => (
                  <li
                    key={`${name}-${i}`}
                    className="flex items-center gap-3 rounded-lg px-3 py-2 text-sm text-gray-200 odd:bg-white/[0.03]"
                  >
                    <span className="flex h-6 w-6 items-center justify-center rounded-full bg-white/10 text-xs text-gray-400">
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
