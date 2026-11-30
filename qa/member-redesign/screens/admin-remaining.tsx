import { AdminInboxContent } from "@/features/admin/inbox/AdminInboxContent";
import { BackupCenterPage } from "@/features/admin/backup/BackupCenterPage";
import { MerchProductList } from "@/features/admin/merch/MerchProductList";
import "@/features/admin/shared/shell/adminDesign.css";
import { fixtures } from "../fixtures/convex-react";
import type { Screen } from "../main";

fixtures["auth:getCurrentAdminAccess"] ??= { role: "superadmin", status: "active", permissions: [] };
fixtures["backups:getBackupCounts"] = { verifiedProfileCount: 12, signed_users: 20 };
fixtures["backups:listBackupExports"] = [];
fixtures["sheetsBackup:getGoogleSheetsBackupStatus"] = { configured: true };
fixtures["notifications:listAdminMine"] = {
  page: [1, 2].map((n) => ({
    notificationId: `n${n}`,
    title: `Roster contoh ${n} perlu review`,
    bodyPreview: "Konfirmasi peserta sebelum jadwal pertandingan dibuat.",
    createdAt: Date.UTC(2026, 10, n),
    readAt: n === 1 ? null : 1,
    resolvedAt: null,
    action: { label: "Review roster" },
  })),
  isDone: true,
  continueCursor: "",
};

const products = ["Jersey komunitas contoh", "Topi contoh dengan nama produk yang panjang"].map(
  (name, n) => ({
    _id: `m${n}`,
    slug: `produk-${n}`,
    name,
    category: "apparel",
    status: "available",
    isVisible: n === 0,
    isFeatured: false,
    sortOrder: n,
    archivedAt: null,
    hasCover: false,
    coverUrl: null,
    imageCount: 0,
  }),
);

const frame = (child: React.ReactNode) => (
  <main className="plp-admin min-h-screen bg-[var(--surface-frame)] p-4 text-[var(--ink)] md:p-8">
    {child}
  </main>
);

export const screens: Screen[] = [
  { path: "/admin-backup", component: BackupCenterPage, bare: true },
  { path: "/admin-inbox", component: () => frame(<AdminInboxContent />), bare: true },
  {
    path: "/admin-merch",
    component: () =>
      frame(
        <MerchProductList
          products={products as never}
          summary={undefined}
          loading={false}
          onEdit={() => {}}
          onCreate={() => {}}
        />,
      ),
    bare: true,
  },
];
