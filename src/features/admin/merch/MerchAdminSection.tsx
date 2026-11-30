import { Component, useState, type ReactNode } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import { RefreshCw } from "lucide-react";
import { getAdminToken } from "@/lib/admin-auth";
import { MerchEditor } from "./MerchEditor";
import { HomepageShowcaseSection } from "./HomepageShowcaseSection";
import { OrderingActivationSection } from "./OrderingActivationSection";
import { MerchProductList } from "./MerchProductList";
import { AdminPageHeader } from "@/features/admin/shared/AdminPage";

// ---------------------------------------------------------------------------
// Error Boundary
// ---------------------------------------------------------------------------

export class MerchBoundary extends Component<{ children: ReactNode }, { hasError: boolean }> {
  state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  render() {
    if (this.state.hasError) {
      return (
        <div className="rounded-2xl border border-rose-200 bg-rose-50 p-8 text-center">
          <p className="text-lg font-bold text-rose-700">Terjadi kesalahan</p>
          <p className="mt-2 text-sm text-rose-600">Merch Management gagal dimuat.</p>
          <button
            type="button"
            onClick={() => this.setState({ hasError: false })}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-rose-600 px-4 py-2 text-sm font-bold text-white hover:bg-rose-700"
          >
            <RefreshCw className="h-4 w-4" /> Coba Lagi
          </button>
        </div>
      );
    }
    return this.props.children;
  }
}

export function MerchContent() {
  const [view, setView] = useState<"list" | "editor">("list");
  const [editId, setEditId] = useState<Id<"merchProducts"> | null>(null);
  const [activeTab, setActiveTab] = useState<"detail" | "media" | "preview" | "variants">("detail");

  const adminToken = getAdminToken() ?? "";
  const products = useQuery(api.merch.listAdmin, { adminToken });
  const summary = useQuery(api.merch.getCatalogSummary, { adminToken });

  const handleEdit = (id: Id<"merchProducts">) => {
    setEditId(id);
    setActiveTab("detail");
    setView("editor");
  };

  const handleCreate = () => {
    setEditId(null);
    setActiveTab("detail");
    setView("editor");
  };

  const handleBack = () => {
    setView("list");
    setEditId(null);
  };

  const handleCreated = (id: Id<"merchProducts">) => {
    setEditId(id);
  };

  if (view === "editor") {
    return (
      <MerchEditor
        productId={editId}
        activeTab={activeTab}
        onTabChange={setActiveTab}
        onBack={handleBack}
        onCreated={handleCreated}
      />
    );
  }

  return (
    <div className="space-y-6 font-['PLP_Member_Interface']">
      <AdminPageHeader title="Merch" description="Kelola produk, media, dan publikasi katalog." />
      {/* Homepage Showcase */}
      <div className="mb-6">
        <HomepageShowcaseSection
          products={products ?? undefined}
          adminToken={adminToken}
          onEdit={handleEdit}
        />
      </div>

      {/* Ordering Activation */}
      <div className="mb-6">
        <OrderingActivationSection adminToken={adminToken} />
      </div>

      <MerchProductList
        products={products ?? undefined}
        summary={summary ?? undefined}
        loading={products === undefined}
        onEdit={handleEdit}
        onCreate={handleCreate}
      />
    </div>
  );
}
