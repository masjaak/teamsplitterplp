import { X } from "lucide-react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { MerchModalErrorBoundary } from "./MerchModalErrorBoundary";
import { MerchQuickViewContent } from "./MerchQuickViewContent";
import type { MerchProduct } from "@/data/merch";

interface MerchQuickViewModalProps {
  product: MerchProduct | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

export function MerchQuickViewModal({ product, open, onOpenChange }: MerchQuickViewModalProps) {
  if (!product) {
    return (
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
          <DialogTitle className="sr-only">Tutup</DialogTitle>
        </DialogContent>
      </Dialog>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="merch-quick-view-content p-0" aria-describedby={undefined}>
        <DialogTitle className="sr-only">Detail Produk</DialogTitle>
        <button
          type="button"
          onClick={() => onOpenChange(false)}
          className="merch-quick-view-close"
          aria-label="Tutup"
        >
          <X className="h-4 w-4" />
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
