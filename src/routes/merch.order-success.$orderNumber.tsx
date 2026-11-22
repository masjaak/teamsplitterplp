import { createFileRoute, Link, useNavigate } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { useQuery as useTanstackQuery } from "@tanstack/react-query";
import { api } from "../../convex/_generated/api";
import { useConvexAuth } from "convex/react";
import { useAuth, useUser } from "@clerk/tanstack-react-start";
import { CheckCircle, ArrowLeft, ShoppingCart, Loader2, AlertTriangle } from "lucide-react";
import { formatCurrency } from "@/lib/use-merch-cart";
import { getSupabaseDevRoomsEnvFromVite, isSupabaseDevMerchOrdersEnabled } from "@/lib/plp-supabase-dev-config";
import { getSupabaseDevMerchOrderByNumber } from "@/lib/plp-supabase-merch-orders";

export const Route = createFileRoute("/merch/order-success/$orderNumber")({
  head: ({ params }) => ({
    meta: [
      { title: `Permintaan ${params.orderNumber} — Merch Pak Login Pak` },
      { name: "robots", content: "noindex" },
    ],
  }),
  component: MerchOrderSuccessPage,
});

function MerchOrderSuccessPage() {
  const { orderNumber } = Route.useParams();
  const convexAuth = useConvexAuth();
  const { user, isLoaded } = useUser();
  const { getToken } = useAuth();
  const supabaseEnv = getSupabaseDevRoomsEnvFromVite();
  const useSupabaseOrders = isSupabaseDevMerchOrdersEnabled(supabaseEnv);
  const isAuthenticated = useSupabaseOrders ? Boolean(user) : convexAuth.isAuthenticated;
  const authLoading = useSupabaseOrders ? !isLoaded : convexAuth.isLoading;
  const navigate = useNavigate();

  const convexOrder = useQuery(
    api.merchOrders.getMyOrderByNumber,
    !useSupabaseOrders && isAuthenticated ? { orderNumber } : "skip",
  );
  const supabaseOrder = useTanstackQuery({
    queryKey: ["plp", "supabase-dev", "merch-order", user?.id, orderNumber],
    queryFn: () => getSupabaseDevMerchOrderByNumber(supabaseEnv, orderNumber, () => getToken()),
    enabled: useSupabaseOrders && isAuthenticated,
    retry: false,
  });
  if (useSupabaseOrders && supabaseOrder.error) throw supabaseOrder.error;
  const order = useSupabaseOrders ? supabaseOrder.data : convexOrder;

  // Auth loading
  if (authLoading) {
    return <SuccessSkeleton />;
  }

  if (!isAuthenticated) {
    return (
      <main className="min-h-screen bg-[var(--surface-body)]">
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 px-4 py-20 text-center">
          <AlertTriangle className="h-12 w-12 text-amber-500" />
          <p className="text-base font-bold text-[var(--ink)]">Masuk untuk melihat detail pesanan</p>
          <button
            type="button"
            onClick={() => navigate({ href: `/sign-in?redirect_url=${encodeURIComponent(`/merch/order-success/${orderNumber}`)}` })}
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
          >
            Masuk
          </button>
        </div>
      </main>
    );
  }

  // Not found / not owner
  if (order === null) {
    return (
      <main className="min-h-screen bg-[var(--surface-body)]">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <Link to="/merch" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <ArrowLeft className="h-4 w-4" /> Merch
          </Link>
        </div>
        <div className="mx-auto flex max-w-lg flex-col items-center justify-center gap-4 px-4 py-20 text-center">
          <AlertTriangle className="h-12 w-12 text-[var(--ink-muted)]" />
          <p className="text-base font-bold text-[var(--ink)]">Pesanan tidak ditemukan</p>
          <p className="text-sm text-[var(--ink-secondary)]">
            Permintaan pesanan tidak tersedia atau bukan milik Anda.
          </p>
          <Link
            to="/merch"
            className="inline-flex min-h-11 items-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 py-2 text-sm font-bold text-[var(--landing-dark)]"
          >
            Kembali ke Merch
          </Link>
        </div>
      </main>
    );
  }

  if (order === undefined) {
    return <SuccessSkeleton />;
  }

  const formattedDate = new Date(order.submittedAt).toLocaleDateString("id-ID", {
    year: "numeric",
    month: "long",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });

  return (
    <main className="merch-order-success-page min-h-screen bg-[var(--surface-body)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/merch" className="flex items-center gap-2 text-sm font-bold text-[var(--ink)]">
            <ArrowLeft className="h-4 w-4" /> Merch
          </Link>
          <span className="text-sm font-bold text-[var(--ink)]">Detail Permintaan</span>
        </div>
      </header>

      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        {/* Success notice */}
        <div className="mb-8 flex flex-col items-center gap-3 text-center">
          <div className="flex h-16 w-16 items-center justify-center rounded-full bg-emerald-100">
            <CheckCircle className="h-8 w-8 text-emerald-600" />
          </div>
          <h1 className="text-xl font-black text-[var(--ink)]">Permintaan Pesanan Terkirim</h1>
          <p className="text-sm text-[var(--ink-secondary)]">
            Admin Pak Login Pak akan meninjau permintaan ini. Pembayaran dan langkah berikutnya belum dilakukan melalui aplikasi.
          </p>
        </div>

        {/* Order info */}
        <div className="rounded-xl border border-[var(--line)] bg-white">
          <div className="border-b border-[var(--line)] px-4 py-3">
            <p className="text-xs text-[var(--ink-muted)]">Nomor Permintaan</p>
            <p className="font-mono text-lg font-bold text-[var(--ink)]">{order.orderNumber}</p>
          </div>
          <div className="space-y-3 px-4 py-4">
            <InfoRow label="Status" value="Menunggu Peninjauan Admin" />
            <InfoRow label="Tanggal" value={formattedDate} />
            <InfoRow label="Subtotal" value={formatCurrency(order.subtotalAmount)} />
            <InfoRow label="Total Barang" value={`${order.totalQuantity} item`} />
            <InfoRow label="Nama Kontak" value={order.contactName} />
            <InfoRow label="Nomor Telepon" value={order.contactPhone} />
            {order.customerNote && <InfoRow label="Catatan" value={order.customerNote} />}
          </div>
        </div>

        {/* Items */}
        <div className="mt-6 rounded-xl border border-[var(--line)] bg-white">
          <div className="border-b border-[var(--line)] px-4 py-3">
            <p className="text-sm font-bold text-[var(--ink)]">Item ({order.items.length})</p>
          </div>
          <div className="divide-y divide-[var(--line)]">
            {order.items.map((item, idx) => (
              <div key={idx} className="flex items-start gap-3 px-4 py-3">
                {item.coverUrlSnapshot ? (
                  <div className="h-12 w-12 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-frame)]">
                    <img src={item.coverUrlSnapshot} alt="" className="h-full w-full object-cover" loading="lazy" />
                  </div>
                ) : (
                  <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-lg bg-[var(--surface-frame)]">
                    <ShoppingCart className="h-5 w-5 text-[var(--ink-muted)]" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-bold text-[var(--ink)]">
                    {item.productNameSnapshot}
                  </p>
                  <p className="text-xs text-[var(--ink-secondary)]">
                    {item.variantNameSnapshot}
                    {item.sizeLabelSnapshot && ` — ${item.sizeLabelSnapshot}`}
                  </p>
                  <p className="mt-1 text-xs text-[var(--ink-secondary)]">
                    {item.quantity} × {formatCurrency(item.unitPriceAmount)}
                  </p>
                </div>
                <p className="text-sm font-bold text-[var(--ink)]">
                  {formatCurrency(item.lineTotalAmount)}
                </p>
              </div>
            ))}
          </div>
          <div className="border-t border-[var(--line)] px-4 py-3">
            <div className="flex items-center justify-between">
              <span className="font-bold text-[var(--ink)]">Total</span>
              <span className="text-lg font-black text-[var(--ink)]">
                {formatCurrency(order.totalAmount)}
              </span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="mt-8 flex flex-col gap-3">
          <Link
            to="/merch"
            className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-[var(--landing-blue)] px-6 text-sm font-bold text-[var(--landing-dark)]"
          >
            Kembali ke Merch
          </Link>
        </div>
      </div>
    </main>
  );
}

function InfoRow({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-center justify-between">
      <span className="text-xs text-[var(--ink-secondary)]">{label}</span>
      <span className="text-sm font-semibold text-[var(--ink)]">{value}</span>
    </div>
  );
}

function SuccessSkeleton() {
  return (
    <main className="min-h-screen bg-[var(--surface-body)]">
      <header className="border-b border-[var(--line)] bg-white">
        <div className="mx-auto flex h-14 max-w-6xl items-center px-4 sm:px-6">
          <div className="h-4 w-20 animate-pulse rounded bg-[var(--surface-frame)]" />
        </div>
      </header>
      <div className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
        <div className="mx-auto mb-8 h-16 w-16 animate-pulse rounded-full bg-[var(--surface-frame)]" />
        <div className="h-64 animate-pulse rounded-xl bg-[var(--surface-frame)]" />
      </div>
    </main>
  );
}
