import { Eye, RadioTower } from "lucide-react";
import type { SupabaseDevAdminAnalyticsStats } from "@/lib/plp-supabase-admin-analytics";
import { MultiLineChart, Widget } from "./DashboardPrimitives";

export function SupabaseAnalyticsOverview({ stats }: { stats: SupabaseDevAdminAnalyticsStats }) {
  return (
    <section className="space-y-5">
      <p className="eyebrow">DEV · Supabase Analytics</p>
      {stats.recentCapped ? (
        <p role="status" className="soft-card p-4 text-sm text-[var(--ink-secondary)]">
          The recent event window reached its 2,000 row cap. Totals remain available when the source
          counter is reconciled.
        </p>
      ) : null}
      <div className="grid gap-4 sm:grid-cols-2">
        <Widget
          icon={Eye}
          label="Landing Views"
          value={stats.landingViews.today}
          sub={`${stats.landingViews.last7d} in 7 days · ${stats.landingViews.total ?? "total not reconciled"}`}
          trend={stats.landingViews.trend7d}
          tone="emerald"
        />
        <Widget
          icon={RadioTower}
          label="App Opens"
          value={stats.appOpens.last24h}
          sub={`${stats.appOpens.activeUsersLast24h} active users in 24h · ${stats.appOpens.total ?? "total not reconciled"}`}
          trend={stats.appOpens.trend7d}
          tone="amber"
        />
      </div>
      <div className="soft-card p-5">
        <p className="text-xs font-bold tracking-wider text-[var(--ink-muted)] uppercase">
          Activity Overview
        </p>
        <h2 className="mt-1 text-lg font-bold text-[var(--ink)]">Last 7 days</h2>
        <div className="mt-4">
          <MultiLineChart
            series={[
              { values: stats.appOpens.trend7d, color: "#0f2742" },
              { values: stats.landingViews.trend7d, color: "#2563eb" },
            ]}
          />
        </div>
      </div>
    </section>
  );
}
