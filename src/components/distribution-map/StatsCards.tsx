import { motion } from "framer-motion";
import { Users, MapPin, Map } from "lucide-react";
import type { CityData } from "@/services/locationAggregator";

interface StatsCardsProps {
  data: CityData[];
}

export function StatsCards({ data }: StatsCardsProps) {
  const totalMembers = data.reduce((sum, d) => sum + d.count, 0);
  const totalCities = data.length;
  const totalProvinces = new Set(data.map((d) => d.province.toLowerCase())).size;

  const cards = [
    { label: "Total Members", value: totalMembers, icon: Users, color: "text-blue-400" },
    { label: "Total Cities", value: totalCities, icon: MapPin, color: "text-emerald-400" },
    { label: "Total Provinces", value: totalProvinces, icon: Map, color: "text-purple-400" },
  ];

  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
      {cards.map((card, i) => (
        <motion.div
          key={card.label}
          initial={{ opacity: 0, y: 20 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ delay: i * 0.1 }}
          className="rounded-xl border border-white/10 bg-white/5 p-5 backdrop-blur-sm"
        >
          <div className="flex items-center gap-3">
            <card.icon className={`h-5 w-5 ${card.color}`} />
            <span className="text-sm text-gray-400">{card.label}</span>
          </div>
          <p className="mt-2 text-3xl font-bold text-white">{card.value.toLocaleString()}</p>
        </motion.div>
      ))}
    </div>
  );
}
