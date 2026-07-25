import { Link } from "@tanstack/react-router";
import { Minus, Plus, ShoppingCart, Trash2, X, AlertTriangle, LogIn, ChevronRight } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { CART_MIN_QUANTITY, CART_MAX_QUANTITY, formatCurrency } from "@/lib/use-merch-cart";
import type { MerchCartItemV2 } from "@/lib/use-merch-cart";
import { useQuery } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useConvexAuth } from "convex/react";

interface MerchCartDrawerProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: MerchCartItemV2[];
  validItems: MerchCartItemV2[];
  staleItems: MerchCartItemV2[];
  totalQuantity: number;
  subtotalAmount: number;
  onIncrement: (cartKey: string) => void;
  onDecrement: (cartKey: string) => void;
  onRemove: (cartKey: string) => void;
  onClear: () => void;
  onUpdatePrice?: (cartKey: string, newPrice: number) => void;
  onMarkStale?: (cartKey: string) => void;
}

export function MerchCartDrawer({
  open,
  onOpenChange,
  items,
  validItems,
  staleItems,
  totalQuantity,
  subtotalAmount,
  onIncrement,
  onDecrement,
  onRemove,
  onClear,
  onUpdatePrice,
}: MerchCartDrawerProps) {
  const isEmpty = items.length === 0;
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const publicSettings = useQuery(api.merch.getPublicLandingSettings);
  const orderingMode = publicSettings?.orderingMode ?? "disabled";
  const orderingEnabled = orderingMode === "request_order";
  const hasStaleItems = staleItems.length > 0;
  const hasValidItems = validItems.length > 0;

  const handleClose = useCallback(() => onOpenChange(false), [onOpenChange]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="merch-cart-drawer-content p-0"
        aria-describedby={undefined}
      >
        <DialogTitle className="sr-only">Keranjang Merch</DialogTitle>
        <div className="merch-cart-drawer flex h-full flex-col">
          <header className="merch-cart-drawer-header flex items-center justify-between border-b border-[var(--line)] px-4 py-3">
            <div className="flex items-center gap-2">
              <ShoppingCart className="h-5 w-5 text-[var(--ink)]" aria-hidden />
              <h2 className="text-base font-bold text-[var(--ink)]">Keranjang Merch</h2>
              {!isEmpty && (
                <span className="text-sm text-[var(--ink-muted)]">
                  ({totalQuantity})
                </span>
              )}
            </div>
            <button
              type="button"
              onClick={handleClose}
              className="merch-cart-drawer-close flex min-h-11 min-w-11 items-center justify-center rounded-full transition-colors hover:bg-[var(--surface-frame)]"
              aria-label="Tutup keranjang"
            >
              <X className="h-5 w-5" aria-hidden />
            </button>
          </header>

          {isEmpty ? (
            <div className="merch-cart-drawer-empty flex flex-1 flex-col items-center justify-center gap-4 p-8 text-center">
              <ShoppingCart className="h-12 w-12 text-[var(--ink-muted)]" aria-hidden />
              <div>
                <p className="text-base font-bold text-[var(--ink)]">
                  Keranjang merch masih kosong.
                </p>
                <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                  Tambahkan produk dari koleksi merchandise.
                </p>
              </div>
              <Link
                to="/merch"
                onClick={handleClose}
                className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
              >
                Lihat Merch
              </Link>
            </div>
          ) : (
            <>
              <div className="merch-cart-drawer-items flex-1 overflow-y-auto px-4 py-3">
                {validItems.map((item) => {
                  const lineTotal = item.unitPriceAmountSnapshot * item.quantity;
                  return (
                    <div
                      key={item.cartKey}
                      className="merch-cart-drawer-item flex gap-3 border-b border-[var(--line)] py-3 last:border-b-0"
                    >
                      <div className="merch-cart-drawer-item-thumb h-16 w-16 flex-shrink-0 overflow-hidden rounded-lg bg-[var(--surface-frame)]">
                        <img
                          src={item.coverUrlSnapshot}
                          alt={item.productNameSnapshot}
                          className="h-full w-full object-cover"
                          loading="lazy"
                        />
                      </div>
                      <div className="flex min-w-0 flex-1 flex-col gap-1">
                        <p className="truncate text-sm font-bold text-[var(--ink)]">
                          {item.productNameSnapshot}
                        </p>
                        <p className="text-xs text-[var(--ink-secondary)]">
                          {item.variantNameSnapshot}
                          {item.sizeLabelSnapshot && ` — ${item.sizeLabelSnapshot}`}
                          {item.colorLabelSnapshot && ` (${item.colorLabelSnapshot})`}
                        </p>
                        {item.priceChanged && (
                          <div className="flex items-center gap-1 rounded bg-amber-50 px-2 py-1 text-[11px] text-amber-700">
                            <AlertTriangle className="h-3 w-3 shrink-0" />
                            <span>Harga produk telah berubah.</span>
                            {onUpdatePrice && (
                              <button
                                type="button"
                                onClick={() => onUpdatePrice(item.cartKey, item.unitPriceAmountSnapshot)}
                                className="ml-1 font-bold underline"
                              >
                                Perbarui Harga
                              </button>
                            )}
                          </div>
                        )}
                        <p className="text-sm font-semibold text-[var(--ink)]">
                          {formatCurrency(lineTotal)}
                        </p>
                        <div className="mt-1 flex items-center gap-2">
                          <div className="merch-cart-drawer-qty flex items-center rounded-lg border border-[var(--line-strong)]">
                            <button
                              type="button"
                              onClick={() => onDecrement(item.cartKey)}
                              disabled={item.quantity <= CART_MIN_QUANTITY}
                              className="merch-cart-qty-btn flex min-h-9 min-w-9 items-center justify-center border-r border-[var(--line-strong)] transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-30"
                              aria-label="Kurangi jumlah"
                            >
                              <Minus className="h-3.5 w-3.5" aria-hidden />
                            </button>
                            <span
                              className="merch-cart-qty-value flex min-w-[36px] items-center justify-center text-sm font-bold text-[var(--ink)]"
                              aria-live="polite"
                            >
                              {item.quantity}
                            </span>
                            <button
                              type="button"
                              onClick={() => onIncrement(item.cartKey)}
                              disabled={item.quantity >= CART_MAX_QUANTITY}
                              className="merch-cart-qty-btn flex min-h-9 min-w-9 items-center justify-center border-l border-[var(--line-strong)] transition-colors hover:bg-[var(--surface-frame)] disabled:opacity-30"
                              aria-label="Tambah jumlah"
                            >
                              <Plus className="h-3.5 w-3.5" aria-hidden />
                            </button>
                          </div>
                          <button
                            type="button"
                            onClick={() => onRemove(item.cartKey)}
                            className="merch-cart-remove-btn flex min-h-9 min-w-9 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-red-50 hover:text-red-600"
                            aria-label={`Hapus ${item.productNameSnapshot}`}
                          >
                            <Trash2 className="h-4 w-4" aria-hidden />
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}

                {staleItems.length > 0 && (
                  <div className="mt-4">
                    <p className="mb-2 text-xs font-bold uppercase tracking-wider text-[var(--ink-muted)]">
                      Perlu Diperiksa ({staleItems.length})
                    </p>
                    {staleItems.map((item) => (
                      <div
                        key={item.cartKey}
                        className="flex items-center gap-3 rounded-lg border border-amber-200 bg-amber-50/50 px-3 py-2"
                      >
                        <AlertTriangle className="h-4 w-4 shrink-0 text-amber-600" />
                        <div className="flex min-w-0 flex-1 flex-col">
                          <p className="truncate text-sm font-semibold text-[var(--ink)]">
                            {item.productNameSnapshot}
                          </p>
                          <p className="text-xs text-amber-700">
                            {item.sizeLabelSnapshot
                              ? `Varian perlu diperiksa: ${item.sizeLabelSnapshot}`
                              : "Varian perlu diperiksa"}
                          </p>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRemove(item.cartKey)}
                          className="flex min-h-9 min-w-9 items-center justify-center rounded-lg text-[var(--ink-muted)] transition-colors hover:bg-red-50 hover:text-red-600"
                          aria-label={`Hapus ${item.productNameSnapshot}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden />
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="merch-cart-drawer-summary border-t border-[var(--line)] px-4 py-4">
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold text-[var(--ink)]">Subtotal</span>
                  <span className="text-lg font-bold text-[var(--ink)]">
                    {formatCurrency(subtotalAmount)}
                  </span>
                </div>
                {staleItems.length > 0 && (
                  <p className="mt-1 text-xs text-amber-700">
                    * {staleItems.length} item tidak termasuk subtotal karena varian perlu diperiksa.
                  </p>
                )}
                <p className="mt-1 text-xs text-[var(--ink-muted)]">
                  Harga dan ketersediaan akan diperiksa kembali saat checkout tersedia.
                </p>
                <div className="mt-3 flex flex-col gap-2">
                  {orderingEnabled ? (
                    <>
                      {!isAuthenticated ? (
                        <Link
                          to="/sign-in"
                          search={{ redirect_url: "/merch/checkout" } as any}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--landing-blue)] text-sm font-bold text-[var(--landing-dark)]"
                        >
                          <LogIn className="h-4 w-4" />
                          Masuk untuk Melanjutkan
                        </Link>
                      ) : hasStaleItems || !hasValidItems ? (
                        <>
                          <button
                            type="button"
                            disabled
                            className="merch-cart-drawer-checkout-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-sm font-bold text-[var(--ink-muted)]"
                          >
                            Periksa kembali varian di keranjang.
                          </button>
                        </>
                      ) : (
                        <Link
                          to="/merch/checkout"
                          onClick={handleClose}
                          className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full bg-[var(--action)] text-sm font-bold text-white hover:bg-[var(--action-hover)]"
                        >
                          Lanjut ke Checkout
                          <ChevronRight className="h-4 w-4" />
                        </Link>
                      )}
                    </>
                  ) : (
                    <>
                      <button
                        type="button"
                        disabled
                        className="merch-cart-drawer-checkout-btn inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-[var(--line-strong)] bg-[var(--surface)] text-sm font-bold text-[var(--ink-muted)]"
                        aria-disabled="true"
                        aria-label="Pemesanan Belum Dibuka"
                      >
                        Pemesanan Belum Dibuka
                      </button>
                    </>
                  )}
                  <p className="text-center text-[11px] text-[var(--ink-muted)]">
                    Checkout dan pemesanan akan tersedia pada tahap berikutnya.
                  </p>
                  <button
                    type="button"
                    onClick={handleClose}
                    className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--ink-secondary)] transition-colors hover:text-[var(--ink)]"
                  >
                    Lanjut Belanja
                  </button>
                </div>
                {items.length > 1 && (
                  <button
                    type="button"
                    onClick={onClear}
                    className="mt-2 inline-flex min-h-11 w-full items-center justify-center gap-1.5 text-xs font-medium text-[var(--ink-muted)] transition-colors hover:text-red-600"
                    aria-label="Kosongkan keranjang"
                  >
                    <Trash2 className="h-3.5 w-3.5" aria-hidden />
                    Kosongkan Keranjang
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
