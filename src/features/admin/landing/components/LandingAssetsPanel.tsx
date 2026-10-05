import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import type { LandingAssetGroup, LandingAssetRow, UpcomingEventSlideRow } from "../model";
import { LandingAssetEditor } from "./LandingAssetEditor";
import { UpcomingEventAdminSection } from "./UpcomingEventAdminSection";

export function LandingAssetsPanel({
  adminToken,
  assets,
  upcomingEventSlides,
  groupedAssets,
  initializing,
}: {
  adminToken: string | null;
  assets: LandingAssetRow[] | undefined;
  upcomingEventSlides: UpcomingEventSlideRow[];
  groupedAssets: LandingAssetGroup[];
  initializing: boolean;
}) {
  return (
    <div className="mt-5 space-y-4">
      <div className="grid gap-3 sm:grid-cols-3">
        <SummaryCard
          label="Total Slots"
          value={
            (assets?.filter((asset) => asset.section !== "Upcoming Event").length ?? 0) +
            (upcomingEventSlides?.length ?? 0)
          }
          loading={!assets || !upcomingEventSlides}
        />
        <SummaryCard
          label="Active Slots"
          value={
            (assets?.filter((asset) => asset.section !== "Upcoming Event" && asset.isActive)
              .length ?? 0) +
            (upcomingEventSlides?.filter((slide) => slide.isActive).length ?? 0)
          }
          loading={!assets || !upcomingEventSlides}
        />
        <SummaryCard
          label="Empty Slots"
          value={
            (assets?.filter((asset) => asset.section !== "Upcoming Event" && !asset.hasImage)
              .length ?? 0) +
            (upcomingEventSlides?.filter((slide) => !slide.hasImage).length ?? 0)
          }
          loading={!assets || !upcomingEventSlides}
        />
      </div>

      {assets === undefined ? (
        <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4 text-sm text-[var(--ink-secondary)]">
          Memuat slot landing...
        </div>
      ) : (
        <div className="space-y-5">
          {groupedAssets.map((group) => (
            <section key={group.section} className="space-y-3">
              {group.section === "Upcoming Event" ? (
                <RouteErrorBoundary
                  fallback={
                    <div className="rounded-2xl border border-rose-500/25 bg-rose-500/10 p-5 text-sm text-rose-700">
                      <p className="font-bold">Data Upcoming Event belum berhasil dimuat.</p>
                      <button
                        type="button"
                        onClick={() => window.location.reload()}
                        className="mt-2 inline-flex min-h-8 items-center justify-center gap-1.5 rounded-lg bg-rose-600 px-3 py-1 text-xs font-semibold text-white hover:bg-rose-700"
                      >
                        Coba lagi
                      </button>
                    </div>
                  }
                >
                  <UpcomingEventAdminSection
                    adminToken={adminToken}
                    slides={upcomingEventSlides}
                    initializing={initializing}
                  />
                </RouteErrorBoundary>
              ) : (
                <>
                  <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface)] p-4">
                    <p className="eyebrow">Landing Section</p>
                    <h3 className="mt-1 text-base font-bold text-[var(--ink)]">
                      {group.section}
                    </h3>
                    <p className="mt-1 text-sm leading-relaxed text-[var(--ink-secondary)]">
                      {group.helper}
                    </p>
                  </div>
                  <div className="grid gap-4 xl:grid-cols-2">
                    {group.assets.map((asset) => (
                      <LandingAssetEditor
                        key={asset.slotKey}
                        adminToken={adminToken}
                        asset={asset}
                      />
                    ))}
                  </div>
                </>
              )}
            </section>
          ))}
        </div>
      )}
    </div>
  );
}

function SummaryCard({
  label,
  value,
  loading,
}: {
  label: string;
  value: number;
  loading: boolean;
}) {
  return (
    <div className="rounded-2xl border border-[var(--line)] bg-[var(--surface-frame)] p-4">
      <p className="text-[11px] font-bold tracking-wider text-[var(--ink-muted)] uppercase">
        {label}
      </p>
      <p className="mt-2 text-2xl font-bold leading-none text-[var(--ink)]">
        {loading ? "..." : value}
      </p>
    </div>
  );
}
