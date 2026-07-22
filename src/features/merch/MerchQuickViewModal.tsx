import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { useState } from "react";
import type { MerchProduct } from "@/data/merch";

const STATUS_LABEL: Record<string, string> = {
  coming_soon: "Coming Soon",
  in_development: "In Development",
  preview: "Preview",
};

interface QuickViewProduct {
  name: string;
  category: string;
  status: string;
  shortDescription: string;
  description?: string;
  priceLabel?: string | null;
  images?: Array<{ src: string; alt: string }>;
  coverUrl?: string;
  coverAlt?: string;
  materials?: string | null;
  sizes?: string[];
  productionNote?: string | null;
}

interface MerchQuickViewModalProps {
  product: MerchProduct | QuickViewProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

function normalizeProduct(p: MerchProduct | QuickViewProduct): QuickViewProduct {
  if ("images" in p && p.images && p.images.length > 0) {
    return p as QuickViewProduct;
  }
  const qv = p as QuickViewProduct;
  if (qv.coverUrl) {
    return {
      ...qv,
      images: [{ src: qv.coverUrl, alt: qv.coverAlt ?? qv.name }],
    };
  }
  return qv;
}

export function MerchQuickViewModal({ product, open, onOpenChange }: MerchQuickViewModalProps) {
  const [imgFailed, setImgFailed] = useState(false);

  if (!product) return null;

  const normalized = normalizeProduct(product);
  const mainImage = normalized.images?.[0];
  const showImage = mainImage && !imgFailed;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{normalized.name}</DialogTitle>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="merch-quick-view-close"
          aria-label="Tutup"
        >
          <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
            <line x1="18" y1="6" x2="6" y2="18" />
            <line x1="6" y1="6" x2="18" y2="18" />
          </svg>
        </button>
        <div className="merch-quick-view-grid">
          <div className="merch-quick-view-media">
            {showImage ? (
              <img
                src={mainImage!.src}
                alt={mainImage!.alt}
                onError={() => setImgFailed(true)}
              />
            ) : (
              <div className="merch-quick-view-media-placeholder">
                <span className="text-xs font-semibold uppercase tracking-wider text-[var(--landing-blue)]">
                  {normalized.category}
                </span>
                <span className="text-sm font-bold text-white/80">{normalized.name}</span>
                <span className="text-xs text-white/40">Desain dalam pengembangan</span>
              </div>
            )}
          </div>
          <div className="merch-quick-view-info">
            <div>
              <p className="merch-quick-view-category">{normalized.category}</p>
              <h3 className="merch-quick-view-name">{normalized.name}</h3>
            </div>

            <span className={`merch-quick-view-status merch-quick-view-status--${normalized.status}`}>
              {STATUS_LABEL[normalized.status] ?? normalized.status}
            </span>

            <p className="merch-quick-view-description">
              {normalized.shortDescription}
            </p>

            {normalized.description && (
              <p className="merch-quick-view-description">
                {normalized.description}
              </p>
            )}

            {normalized.priceLabel && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Harga</span>
                <span className="merch-quick-view-detail-value">{normalized.priceLabel}</span>
              </div>
            )}

            {normalized.sizes && normalized.sizes.length > 0 && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Ukuran Tersedia</span>
                <span className="merch-quick-view-detail-value">
                  {normalized.sizes.join(", ")}
                </span>
              </div>
            )}

            {normalized.materials && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Bahan</span>
                <span className="merch-quick-view-detail-value">{normalized.materials}</span>
              </div>
            )}

            {normalized.productionNote && (
              <div className="merch-quick-view-detail-row">
                <span className="merch-quick-view-detail-label">Catatan Produksi</span>
                <span className="merch-quick-view-detail-value">{normalized.productionNote}</span>
              </div>
            )}

            <div className="merch-quick-view-cta">
              Pemesanan Segera Dibuka
            </div>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
