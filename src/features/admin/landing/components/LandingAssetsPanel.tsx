import { useState } from "react";
import { RouteErrorBoundary } from "@/components/RouteErrorBoundary";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  ADMIN_TAB,
  ADMIN_TAB_LIST,
  ADMIN_TAB_PANEL,
  AdminNote,
  AdminRecordTable,
} from "../../shared/AdminPage";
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
  const editable = groupedAssets.flatMap((group) => group.assets);
  const [selectedKey, setSelectedKey] = useState<string | null>(null);
  const selected = editable.find((asset) => asset.slotKey === selectedKey) ?? editable[0];
  return (
    <Tabs defaultValue="visual" className="space-y-6">
      <TabsList className={ADMIN_TAB_LIST} aria-label="Bagian Landing Assets">
        <TabsTrigger value="visual" className={ADMIN_TAB}>
          Aset visual
        </TabsTrigger>
        <TabsTrigger value="upcoming" className={ADMIN_TAB}>
          Upcoming Event
        </TabsTrigger>
        <TabsTrigger value="status" className={ADMIN_TAB}>
          Status aset
        </TabsTrigger>
      </TabsList>

      <TabsContent value="visual" forceMount className={`space-y-6 ${ADMIN_TAB_PANEL}`}>
        <AdminRecordTable
          label="Aset visual"
          template="minmax(0,1.4fr) minmax(0,1.4fr) minmax(0,.8fr)"
          loadingText="Memuat slot landing..."
          emptyText="Belum ada slot aset visual."
          rows={assets === undefined ? undefined : editable}
          rowKey={(asset) => asset.slotKey}
          columns={[
            { header: "Slot", kind: "title", cell: (asset) => asset.title || asset.label },
            {
              header: "Konten",
              cell: (asset) =>
                `${asset.section} · ${asset.hasImage ? "Ada gambar" : "Belum ada gambar"} · ${asset.isActive ? "Aktif" : "Nonaktif"}`,
            },
            {
              header: "Tindakan",
              kind: "actions",
              cell: (asset) => (
                <Button
                  type="button"
                  variant="outline"
                  aria-pressed={asset.slotKey === selected?.slotKey}
                  aria-label={`Edit aset ${asset.title || asset.label}`}
                  onClick={() => setSelectedKey(asset.slotKey)}
                >
                  Edit aset
                </Button>
              ),
            },
          ]}
        />
        {/* Every editor stays mounted so switching rows keeps unsaved input. */}
        {editable.map((asset) => (
          <div key={asset.slotKey} hidden={asset.slotKey !== selected?.slotKey}>
            <LandingAssetEditor adminToken={adminToken} asset={asset} />
          </div>
        ))}
        <AdminNote title="Preview sebelum publikasi">
          Krop desktop/mobile dan identitas slide tetap stabil.
        </AdminNote>
      </TabsContent>

      <TabsContent value="upcoming" forceMount className={ADMIN_TAB_PANEL}>
        {assets === undefined ? (
          <p className="text-sm text-[var(--ink-secondary)]">Memuat slot landing...</p>
        ) : (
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
        )}
      </TabsContent>

      <TabsContent value="status" forceMount className={ADMIN_TAB_PANEL}>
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
                .length ?? 0) + (upcomingEventSlides?.filter((slide) => slide.isActive).length ?? 0)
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
      </TabsContent>
    </Tabs>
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
