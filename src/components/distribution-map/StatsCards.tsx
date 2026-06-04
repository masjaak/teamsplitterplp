import { motion } from "framer-motion";
import { Users, MapPin, Map, Crown } from "lucide-react";
import type { CityData } from "@/services/locationAggregator";
import type { ProvinceData } from "@/services/provinceAggregator";
import { CountUp } from "./CountUp";

interface StatsCardsProps {
  cities: CityData[];
  provinces: ProvinceData[];
}

export function StatsCards({ cities, provinces }: StatsCardsProps) {
  const totalMembers = cities.reduce((sum, d) => sum + d.count, 0);
  const largest = provinces[0];

  const numericCards = [
    { label: "Total Members", value: totalMembers, icon: Users, color: "text-sky-400" },
    { label: "Total Cities", value: cities.length, icon: MapPin, color: "text-emerald-400" },
    { label: "Total Provinces", value: provinces.length, icon: Map, color: "text-violet-400" },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
      {numericCards.map((card, i) => (
        <motion.div
          key={card.label}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.08 }}
          className="rounded-2xl border border-white/10 bg-white/[0.04] p-5 shadow-[0_1px_0_0_rgba(255,255,255,0.04)_inset] backdrop-blur-sm"
        >
          <div className="flex items-center gap-2.5">
            <card.icon className={`h-4 w-4 ${card.color}`} />
            <span className="text-xs font-medium tracking-wide text-gray-400 uppercase">
              {card.label}
            </span>
          </div>
          <p className="mt-3 text-3xl font-semibold text-white">
            <CountUp value={card.value} />
          </p>
        </motion.div>
      ))}

      <motion.div
        initial={{ opacity: 0, y: 16 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.24 }}
        className="rounded-2xl border border-amber-400/20 bg-gradient-to-br from-amber-500/[0.08] to-transparent p-5 backdrop-blur-sm"
      >
        <div className="flex items-center gap-2.5">
          <Crown className="h-4 w-4 text-amber-400" />
          <span className="text-xs font-medium tracking-wide text-gray-400 uppercase">
            Largest Region
          </span>
        </div>
        <p className="mt-3 truncate text-xl font-semibold text-white" title={largest?.province}>
          {largest?.province ?? "—"}
        </p>
        <p className="text-sm text-amber-300/80">{largest ? `${largest.count} members` : ""}</p>
      </motion.div>
    </div>
  );
}
