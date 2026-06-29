import type { RoomStats } from "./types";

export function RoomStatsCards({ stats }: { stats: RoomStats }) {
  return (
    <section className="mb-6 grid grid-cols-2 gap-3 md:grid-cols-4 lg:grid-cols-7">
      <Stat label="Total Submit" value={stats.total} />
      <Stat label="Valid" value={stats.valid} />
      <Stat label="Ready" value={stats.ready} />
      <Stat label="Tentative" value={stats.tentative} />
      <Stat label="Cadangan" value={stats.cadangan} />
      <Stat label="Tim Lengkap" value={stats.complete} />
      <Stat label="Waiting List" value={stats.waiting} />
    </section>
  );
}

function Stat({ label, value }: { label: string; value: number }) {
  return (
    <div className="soft-card p-3">
      <div className="text-xs text-muted-foreground">{label}</div>
      <div className="mt-1 text-xl font-semibold">{value}</div>
    </div>
  );
}
