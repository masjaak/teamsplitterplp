import { MapPin, Layers } from "lucide-react";
import type { MapMode } from "./DistributionMap";

interface MapModeToggleProps {
  mode: MapMode;
  onChange: (mode: MapMode) => void;
}

export function MapModeToggle({ mode, onChange }: MapModeToggleProps) {
  const options: { value: MapMode; label: string; icon: React.ReactNode }[] = [
    { value: "markers", label: "Markers", icon: <MapPin className="h-4 w-4" /> },
    { value: "heatmap", label: "Heatmap", icon: <Layers className="h-4 w-4" /> },
  ];
  return (
    <div className="inline-flex rounded-[12px] border border-[var(--line-strong)] bg-[var(--surface)] p-1">
      {options.map((o) => (
        <button
          key={o.value}
          onClick={() => onChange(o.value)}
          className={
            "inline-flex items-center gap-1.5 rounded-[9px] px-3 py-1.5 text-sm font-medium transition-colors " +
            (mode === o.value
              ? "bg-[var(--action)] text-white"
              : "text-[var(--ink-secondary)] hover:text-[var(--ink)]")
          }
        >
          {o.icon}
          {o.label}
        </button>
      ))}
    </div>
  );
}
