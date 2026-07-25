import { createFileRoute, useNavigate, Link } from "@tanstack/react-router";
import { useState, useCallback, useEffect, useMemo } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../convex/_generated/api";
import { useMerchCart } from "@/lib/use-merch-cart";
import { useConvexAuth } from "convex/react";
import { extractErrorMessage } from "@/lib/errors";
import { ShoppingCart, AlertTriangle, Loader2, ArrowLeft, Check, X, ChevronRight, LogIn } from "lucide-react";
import { formatCurrency } from "@/lib/use-merch-cart";

function generateIdempotencyKey(): string {
  return `ck-${Date.now()}-${Math.random().toString(36).substring(2, 10)}`;
}

export const Route = createFileRoute("/merch/checkout")({
  head: () => ({
    meta: [
      { title: "Konfirmasi Permintaan Pesanan — Merch Pak Login Pak" },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MerchCheckoutPage,
});

function MerchCheckoutPage() {
  const { isAuthenticated, isLoading: authLoading } = useConvexAuth();
  const navigate = useNavigate();
  const cart = useMerchCart();
  const [idempotencyKey, setIdempotencyKey] = useState(generateIdempotencyKey);

  // Contact form state
  const [contactName, setContactName] = useState("");
  const [contactPhone, setContactPhone] = useState("");
  const [customerNote, setCustomerNote] = useState("");
  const [formErrors, setFormErrors] = useState<Record<string, string>>({});

  // Submit state
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const submitOrder = useMutation(api.merchOrders.submitOrderRequest);

  // Preview query - only when authenticated and cart is hydrated
  const previewLines = useMemo(() => {
    return cart.validItems.map((item) => ({
      variantId: item.variantId as any,
      quantity: item.quantity,
    }));
  }, [cart.validItems]);

  const preview = useQuery(
    api.merchOrders.getCheckoutPreview,
    isAuthenticated && cart.isHydrated && previewLines.length > 0 ? { lines: previewLines } : "skip",
  );

  // Auth loading / cart hydration
  if (!cart.isHydrated) {
    return <CheckoutSkeleton />;
  }

  // Empty cart
  if (cart.validItems.length === 0) {
    return (
      <main className="min-h-screen bg-[var(--surface-body)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link to="/merch" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <ArrowLeft className="h-4 w-4" /> Merch
          </Link>
        </div>
        <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 px-4 py-20 text-center">
          <ShoppingCart className="h-12 w-12 text-[var(--ink-muted)]" />
          <p className="text-base font-bold text-[var(--ink)]">Keranjang merch masih kosong</p>
          <Link
            to="/merch"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
          >
            Lihat Koleksi Merch
          </Link>
        </div>
      </main>
    );
  }

  // Unauthenticated
  if (authLoading) {
    return <CheckoutSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-[var(--surface-body)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link to="/merch" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <ArrowLeft className="h-4 w-4" /> Merch
          </Link>
        </div>
        <div className="mx-auto flex max-w-md flex-col items-center justify-center gap-4 px-4 py-20 text-center">
          <LogIn className="h-12 w-12 text-[var(--ink-muted)]" />
          <p className="text-base font-bold text-[var(--ink)]">Masuk untuk melanjutkan</p>
          <p className="text-sm text-[var(--ink-secondary)]">
            Keranjang tetap tersimpan setelah kamu masuk.
          </p>
          <button
            type="button"
            onClick={() => {
              const callbackUrl = window.location.pathname;
              navigate({ to: "/sign-in", search: { redirect_url: callbackUrl } as any });
            }}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
          >
            Masuk
          </button>
          <Link
            to="/merch"
            className="inline-flex min-h-11 items-center justify-center text-sm font-semibold text-[var(--ink-secondary)]"
          >
            Kembali ke Merch
          </Link>
        </div>
      </main>
    );
  }

  const previewLinesAreValid = preview && preview.ok !== undefined;

  return (
    <main className="merch-checkout-page min-h-screen bg-[var(--surface-body)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/merch" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <ArrowLeft className="h-4 w-4" /> Merch
          </Link>
          <span className="text-sm font-bold text-[var(--ink)]">Checkout</span>
        </div>
      </header>

      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <div className="mb-6">
          <h1 className="text-xl font-black text-[var(--ink)]">Konfirmasi Permintaan Pesanan</h1>
          <p className="mt-1 text-sm text-[var(--ink-secondary)]">
            Periksa produk dan informasi kontak sebelum mengirim permintaan ke admin Pak Login Pak.
          </p>
        </div>

        {submitError && (
          <div className="mb-6 flex items-start gap-3 rounded-xl border border-rose-200 bg-rose-50 p-4">
            <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-rose-500" />
            <div>
              <p className="text-sm font-bold text-rose-700">Gagal mengirim permintaan</p>
              <p className="mt-1 text-sm text-rose-600">{submitError}</p>
            </div>
          </div>
        )}

        {/* Ordering disabled */}
        {preview && preview.orderingMode !== "request_order" ? (
          <div className="rounded-xl border border-amber-200 bg-amber-50 p-6 text-center">
            <p className="text-base font-bold text-amber-800">Pemesanan merch belum dibuka.</p>
            <p className="mt-2 text-sm text-amber-700">
              Saat ini admin belum membuka pemesanan. Silakan cek kembali nanti.
            </p>
            <Link
              to="/merch"
              className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
            >
              Kembali ke Merch
            </Link>
          </div>
        ) : !previewLinesAreValid ? (
          <CheckoutSkeleton />
        ) : (
          <div className="grid gap-6 lg:grid-cols-5">
            {/* Main content */}
            <div className="space-y-6 lg:col-span-3">
              {/* Order Items */}
              <CheckoutItemsSection
                preview={preview}
                cart={cart}
              />

              {/* Contact Information */}
              <CheckoutContactSection
                contactName={contactName}
                contactPhone={contactPhone}
                customerNote={customerNote}
                formErrors={formErrors}
                onNameChange={setContactName}
                onPhoneChange={setContactPhone}
                onNoteChange={setCustomerNote}
              />
            </div>

            {/* Summary sidebar */}
            <div className="lg:col-span-2">
              <div className="sticky top-6 space-y-4">
                {/* Price Summary */}
                <CheckoutSummary
                  preview={preview}
                  contactName={contactName}
                  contactPhone={contactPhone}
                  submitting={submitting}
                  onSubmit={async () => {
                    // Validate
                    const errs: Record<string, string> = {};
                    if (!contactName.trim()) errs.contactName = "Nama wajib diisi.";
                    if (contactName.trim().length < 2) errs.contactName = "Nama terlalu pendek.";
                    if (!contactPhone.trim()) errs.contactPhone = "Nomor telepon wajib diisi.";
                    if (contactPhone.trim().length < 8) errs.contactPhone = "Nomor telepon tidak valid.";
                    setFormErrors(errs);
                    if (Object.keys(errs).length > 0) return;

                    setSubmitting(true);
                    setSubmitError(null);
                    try {
                      const result = await submitOrder({
                        lines: cart.validItems.map((item) => ({
                          variantId: item.variantId as any,
                          quantity: item.quantity,
                        })),
                        contactName: contactName.trim(),
                        contactPhone: contactPhone.trim(),
                        customerNote: customerNote.trim() || undefined,
                        idempotencyKey,
                      });
                      if (result.created) {
                        cart.clearCart();
                        navigate({ to: "/merch/order-success/$orderNumber", params: { orderNumber: result.orderNumber } });
                      } else {
                        setIdempotencyKey(generateIdempotencyKey());
                        navigate({ to: "/merch/order-success/$orderNumber", params: { orderNumber: result.orderNumber } });
                      }
                    } catch (err) {
                      setSubmitError(extractErrorMessage(err, "Gagal mengirim permintaan. Silakan coba lagi."));
                    } finally {
                      setSubmitting(false);
                    }
                  }}
                />
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}

function CheckoutItemsSection({
  preview,
  cart,
}: {
  preview: any;
  cart: ReturnType<typeof useMerchCart>;
}) {
  if (!preview) return null;

  const hasPriceChanges = preview.lines?.some(
    (line: any, i: number) =>
      line.valid &&
      cart.validItems[i] &&
      line.unitPrice !== cart.validItems[i].unitPriceAmountSnapshot,
  );

  return (
    <div className="rounded-xl border border-[var(--line)] bg-white">
      <div className="border-b border-[var(--line)] px-4 py-3">
        <p className="text-sm font-bold text-[var(--ink)]">
          Pesanan ({preview.lineCount ?? cart.validItems.length} item)
        </p>
      </div>

      {hasPriceChanges && (
        <div className="flex items-start gap-2 border-b border-amber-200 bg-amber-50 px-4 py-3">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
          <p className="text-xs text-amber-700">
            Beberapa harga telah berubah. Harga yang ditampilkan adalah harga terbaru.
          </p>
        </div>
      )}

      <div className="divide-y divide-[var(--line)]">
        {preview.lines?.map((line: any, idx: number) => (
          <div key={line.variantId ?? idx} className="flex gap-3 px-4 py-3">
            <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-frame)]">
              {line.coverUrl ? (
                <img src={line.coverUrl} alt="" className="h-full w-full object-cover" loading="lazy" />
              ) : (
                <div className="flex h-full items-center justify-center">
                  <ShoppingCart className="h-5 w-5 text-[var(--ink-muted)]" />
                </div>
              )}
            </div>
            <div className="flex min-w-0 flex-1 flex-col gap-1">
              <p className="truncate text-sm font-bold text-[var(--ink)]">
                {line.productName || "Produk"}
              </p>
              <p className="text-xs text-[var(--ink-secondary)]">
                {line.variantName || "Varian"}
                {line.sizeLabel && ` — ${line.sizeLabel}`}
                {line.colorLabel && ` (${line.colorLabel})`}
              </p>
              <div className="flex items-center justify-between">
                <span className="text-xs text-[var(--ink-secondary)]">
                  {line.quantity} × {line.unitPrice !== null ? formatCurrency(line.unitPrice) : "-"}
                </span>
                <span className="text-sm font-bold text-[var(--ink)]">
                  {line.valid && line.unitPrice !== null
                    ? formatCurrency(line.unitPrice * line.quantity)
                    : "-"}
                </span>
              </div>
              {!line.valid && line.error && (
                <div className="flex items-center gap-1 rounded bg-rose-50 px-2 py-1 text-xs text-rose-600">
                  <AlertTriangle className="h-3 w-3 shrink-0" />
                  {line.error}
                </div>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function CheckoutContactSection({
  contactName,
  contactPhone,
  customerNote,
  formErrors,
  onNameChange,
  onPhoneChange,
  onNoteChange,
}: {
  contactName: string;
  contactPhone: string;
  customerNote: string;
  formErrors: Record<string, string>;
  onNameChange: (v: string) => void;
  onPhoneChange: (v: string) => void;
  onNoteChange: (v: string) => void;
}) {
  return (
    <div className="rounded-xl border border-[var(--line)] bg-white">
      <div className="border-b border-[var(--line)] px-4 py-3">
        <p className="text-sm font-bold text-[var(--ink)]">Informasi Kontak</p>
      </div>
      <div className="space-y-4 px-4 py-4">
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            Nama <span className="text-rose-500">*</span>
          </label>
          <input
            type="text"
            value={contactName}
            onChange={(e) => onNameChange(e.target.value)}
            placeholder="Nama lengkap"
            maxLength={120}
            className={
              "mt-1 h-11 w-full rounded-xl border bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)] " +
              (formErrors.contactName ? "border-rose-300" : "border-[var(--line)]")
            }
          />
          {formErrors.contactName && (
            <p className="mt-1 text-xs text-rose-600">{formErrors.contactName}</p>
          )}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            Nomor Telepon / WhatsApp <span className="text-rose-500">*</span>
          </label>
          <input
            type="tel"
            value={contactPhone}
            onChange={(e) => onPhoneChange(e.target.value)}
            placeholder="08xxxxxxxxxx"
            maxLength={20}
            className={
              "mt-1 h-11 w-full rounded-xl border bg-[var(--surface-frame)] px-3 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)] " +
              (formErrors.contactPhone ? "border-rose-300" : "border-[var(--line)]")
            }
          />
          {formErrors.contactPhone && (
            <p className="mt-1 text-xs text-rose-600">{formErrors.contactPhone}</p>
          )}
        </div>
        <div>
          <label className="block text-xs font-semibold text-[var(--ink-secondary)]">
            Catatan untuk Admin
          </label>
          <textarea
            value={customerNote}
            onChange={(e) => onNoteChange(e.target.value)}
            placeholder="Opsional — misal: preferensi warna atau catatan lain"
            maxLength={500}
            rows={3}
            className="mt-1 w-full rounded-xl border border-[var(--line)] bg-[var(--surface-frame)] px-3 py-2 text-sm text-[var(--ink)] placeholder:text-[var(--ink-muted)] focus:outline-2 focus:outline-[var(--ring)] resize-y"
          />
          <p className="mt-1 text-xs text-[var(--ink-muted)]">{customerNote.length}/500</p>
        </div>
      </div>
    </div>
  );
}

function CheckoutSummary({
  preview,
  contactName,
  contactPhone,
  submitting,
  onSubmit,
}: {
  preview: any;
  contactName: string;
  contactPhone: string;
  submitting: boolean;
  onSubmit: () => Promise<void>;
}) {
  const hasInvalidLines = preview?.lines?.some((l: any) => !l.valid);
  const canSubmit = !submitting && !hasInvalidLines && contactName.trim() && contactPhone.trim();

  return (
    <>
      <div className="rounded-xl border border-[var(--line)] bg-white">
        <div className="border-b border-[var(--line)] px-4 py-3">
          <p className="text-sm font-bold text-[var(--ink)]">Ringkasan</p>
        </div>
        <div className="space-y-2 px-4 py-3">
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--ink-secondary)]">Subtotal</span>
            <span className="font-bold text-[var(--ink)]">
              {preview ? formatCurrency(preview.subtotal ?? 0) : "-"}
            </span>
          </div>
          <div className="flex items-center justify-between text-sm">
            <span className="text-[var(--ink-secondary)]">Total Barang</span>
            <span className="font-bold text-[var(--ink)]">{preview?.totalQuantity ?? 0}</span>
          </div>
        </div>
      </div>

      <div className="rounded-xl border border-[var(--line)] bg-amber-50 px-4 py-3">
        <p className="text-xs text-amber-800">
          <strong>Perhatian:</strong> Harga akan diverifikasi kembali saat permintaan dikirim. Permintaan ini belum termasuk pembayaran dan belum otomatis dikonfirmasi.
        </p>
      </div>

      <button
        type="button"
        onClick={onSubmit}
        disabled={!canSubmit}
        className="inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-xl bg-[var(--action)] px-6 text-sm font-bold text-white transition-colors hover:bg-[var(--action-hover)] disabled:cursor-not-allowed disabled:opacity-50"
      >
        {submitting ? (
          <>
            <Loader2 className="h-4 w-4 animate-spin" />
            Mengirim Permintaan...
          </>
        ) : (
          <>
            Kirim Permintaan Pesanan
            <ChevronRight className="h-4 w-4" />
          </>
        )}
      </button>
    </>
  );
}

function CheckoutSkeleton() {
  return (
    <main className="min-h-screen bg-[var(--surface-body)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <div className="h-4 w-20 animate-pulse rounded bg-[var(--surface-frame)]" />
        </div>
      </header>
      <div className="mx-auto max-w-4xl px-4 py-6 sm:px-6">
        <div className="mb-6 h-6 w-64 animate-pulse rounded bg-[var(--surface-frame)]" />
        <div className="grid gap-6 lg:grid-cols-5">
          <div className="space-y-4 lg:col-span-3">
            <div className="h-48 animate-pulse rounded-xl bg-[var(--surface-frame)]" />
            <div className="h-48 animate-pulse rounded-xl bg-[var(--surface-frame)]" />
          </div>
          <div className="lg:col-span-2">
            <div className="h-64 animate-pulse rounded-xl bg-[var(--surface-frame)]" />
          </div>
        </div>
      </div>
    </main>
  );
}