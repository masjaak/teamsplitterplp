import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MerchModalErrorBoundary } from "./MerchModalErrorBoundary";
import { MerchQuickViewContent } from "./MerchQuickViewContent";
import type { MerchProduct } from "@/data/merch";

interface QuickViewProduct {
  name: string;
  category: string;
  status: string;
  shortDescription: string;
  description?: string;
  price?: number;
  priceLabel?: string | null;
  images?: Array<{ src: string; alt: string }>;
  coverUrl?: string;
  coverAlt?: string;
  sizes?: string[];
  sizeGuide?: string | null;
  materials?: string | null;
  careInstructions?: string | null;
  productionNote?: string | null;
  slug?: string;
}

interface MerchQuickViewModalProps {
  product: MerchProduct | QuickViewProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MerchQuickViewModal({ product, open, onOpenChange }: MerchQuickViewModalProps) {
  const isReady = product !== null && product !== undefined;

  if (!product) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Tutup</DialogTitle>
        </DialogContent>
      </Dialog>
    );
  }

  if (!isReady) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Memuat...</DialogTitle>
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
          <div className="flex min-h-[200px] items-center justify-center p-8">
            <p className="text-sm text-[var(--ink-muted)]">Memuat...</p>
          </div>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">{isReady ? "Detail Produk" : "Memuat..."}</DialogTitle>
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
        <MerchModalErrorBoundary onClose={() => onOpenChange(false)}>
          <MerchQuickViewContent
            product={product}
            onOpenChange={onOpenChange}
          />
        </MerchModalErrorBoundary>
      </DialogContent>
    </Dialog>
  );
}
