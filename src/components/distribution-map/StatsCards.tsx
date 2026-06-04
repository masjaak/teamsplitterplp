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
    { label: "Total Members", value: totalMembers, icon: Users },
    { label: "Total Cities", value: cities.length, icon: MapPin },
    { label: "Total Provinces", value: provinces.length, icon: Map },
  ];

  return (
    <div className="grid grid-cols-2 gap-4 md:gap-5 lg:grid-cols-4">
      {numericCards.map((card, i) => (
        <motion.div
          key={card.label}
          initial={{ opacity: 0, y: 12 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.06 }}
          className="soft-card"
        >
          <div className="flex items-center gap-2 text-[var(--ink-muted)]">
            <card.icon className="h-4 w-4" />
            <span className="text-xs font-semibold tracking-wider uppercase">{card.label}</span>
          </div>
          <p className="mt-3 text-4xl font-semibold tracking-tight text-[var(--ink)]">
            <CountUp value={card.value} />
          </p>
        </motion.div>
      ))}

      <motion.div
        initial={{ opacity: 0, y: 12 }}
        animate={{ opacity: 1, y: 0 }}
        transition={{ delay: 0.18 }}
        className="soft-card"
      >
        <div className="flex items-center gap-2 text-[var(--ink-muted)]">
          <Crown className="h-4 w-4" />
          <span className="text-xs font-semibold tracking-wider uppercase">Largest Region</span>
        </div>
        <p
          className="mt-3 truncate text-2xl font-semibold tracking-tight text-[var(--ink)]"
          title={largest?.province}
        >
          {largest?.province ?? "—"}
        </p>
        <p className="text-sm text-[var(--ink-secondary)]">
          {largest ? `${largest.count} members` : ""}
        </p>
      </motion.div>
    </div>
  );
}
