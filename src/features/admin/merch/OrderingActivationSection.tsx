import { useEffect, useMemo, useState } from "react";
import { useQuery, useMutation } from "convex/react";
import { api } from "../../../../convex/_generated/api";
import { ChevronRight, Loader2, Check, X, AlertTriangle } from "lucide-react";
import { extractErrorMessage } from "@/lib/errors";
import { getSupabaseDevRoomsEnvFromVite, isSupabaseDevMerchOrdersEnabled } from "@/lib/plp-supabase-dev-config";
import {
  getSupabaseDevMerchOrderingReadiness,
  setSupabaseDevMerchOrderingMode,
  type SupabaseDevMerchOrderingReadiness,
} from "@/lib/plp-supabase-merch-order-admin";

// ---------------------------------------------------------------------------
// Ordering Activation Section
// ---------------------------------------------------------------------------

export function OrderingActivationSection({ adminToken }: { adminToken: string }) {
  const env = useMemo(() => getSupabaseDevRoomsEnvFromVite(), []);
  const useSupabase = isSupabaseDevMerchOrdersEnabled(env);
  const settings = useQuery(api.merch.getAdminSettings, useSupabase ? "skip" : { adminToken });
  const convexReadiness = useQuery(
    api.merchOrders.getOrderingReadiness,
    useSupabase ? "skip" : { adminToken },
  );
  const [supabaseReadinessState, setSupabaseReadinessState] = useState<
    { data: SupabaseDevMerchOrderingReadiness } | { error: unknown } | null
  >(null);
  const [readinessRevision, setReadinessRevision] = useState(0);
  useEffect(() => {
    let active = true;
    setSupabaseReadinessState(null);
    if (useSupabase && adminToken) {
      void getSupabaseDevMerchOrderingReadiness(env, adminToken)
        .then((data) => {
          if (active) setSupabaseReadinessState({ data });
        })
        .catch((error: unknown) => {
          if (active) setSupabaseReadinessState({ error });
        });
    }
    return () => {
      active = false;
    };
  }, [adminToken, env, readinessRevision, useSupabase]);
  const supabaseReadiness =
    supabaseReadinessState && "data" in supabaseReadinessState
      ? supabaseReadinessState.data
      : undefined;
  const supabaseReadinessError =
    supabaseReadinessState && "error" in supabaseReadinessState
      ? supabaseReadinessState.error
      : undefined;
  const readiness = useSupabase ? supabaseReadiness : convexReadiness;
  const setOrderingMode = useMutation(api.merchOrders.setOrderingMode);
  const [busy, setBusy] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const orderingMode = useSupabase
    ? supabaseReadiness?.orderingMode ?? "disabled"
    : settings?.orderingMode ?? "disabled";
  const isOpen = orderingMode === "request_order";

  const showToast = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 3000);
  };

  const handleToggle = async (open: boolean) => {
    setBusy(true);
    try {
      const nextMode = open ? "request_order" : "disabled";
      if (useSupabase) {
        await setSupabaseDevMerchOrderingMode(env, adminToken, nextMode);
        setReadinessRevision((revision) => revision + 1);
      } else {
        await setOrderingMode({ adminToken, orderingMode: nextMode });
      }
      showToast(open ? "Permintaan pesanan dibuka" : "Permintaan pesanan ditutup");
      setConfirmOpen(false);
    } catch (err) {
      showToast(extractErrorMessage(err, "Gagal mengubah"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-xl border border-[var(--line)] bg-[var(--surface)]">
      {toast && (
        <div className="fixed right-4 top-4 z-50 rounded-xl bg-emerald-600 px-4 py-2 text-sm font-bold text-white shadow-lg">
          {toast}
        </div>
      )}

      <button
        type="button"
        onClick={() => setExpanded(!expanded)}
        className="flex w-full items-center justify-between px-4 py-3 text-left"
      >
        <div className="flex items-center gap-3">
          <AlertTriangle className="h-4 w-4 text-[var(--ink-muted)]" />
          <div>
            <p className="text-sm font-bold text-[var(--ink)]">
              Permintaan Pesanan Merch
              <span
                className={`ml-2 rounded-full px-2 py-0.5 text-[11px] font-bold ${
                  isOpen
                    ? "bg-emerald-100 text-emerald-700"
                    : "bg-amber-100 text-amber-700"
                }`}
              >
                {isOpen ? "Dibuka" : "Belum Dibuka"}
              </span>
            </p>
            <p className="text-xs text-[var(--ink-secondary)]">
              {isOpen
                ? "Member dapat mengirim permintaan pesanan merch."
                : "Pemesanan merch sedang ditutup."}
            </p>
          </div>
        </div>
        <ChevronRight
          className={`h-4 w-4 text-[var(--ink-muted)] transition-transform ${expanded ? "rotate-90" : ""}`}
        />
      </button>

      {expanded && (
        <div className="border-t border-[var(--line)] p-4 space-y-4">
          {/* Readiness */}
          <div>
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-[var(--ink-muted)]">
              Kesiapan Pemesanan
            </p>
            <div className="space-y-2">
              {useSupabase && supabaseReadinessError ? (
                <p role="alert" className="text-xs text-rose-700">
                  {extractErrorMessage(supabaseReadinessError, "Gagal memeriksa kesiapan pemesanan.")}
                </p>
              ) : readiness === undefined ? (
                <div className="flex items-center gap-2">
                  <Loader2 className="h-4 w-4 animate-spin text-[var(--ink-muted)]" />
                  <span className="text-xs text-[var(--ink-muted)]">Memeriksa...</span>
                </div>
              ) : (
                <>
                  <div className="flex items-center gap-2 text-sm">
                    {readiness.sourceMode === "managed" ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <X className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="text-[var(--ink)]">Mode managed aktif</span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {readiness.orderableProductCount > 0 ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <X className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="text-[var(--ink)]">
                      {readiness.orderableProductCount} produk siap dipesan
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {readiness.activeVariantCount > 0 ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <X className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="text-[var(--ink)]">
                      {readiness.activeVariantCount} varian aktif
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-sm">
                    {readiness.pricedVariantCount > 0 ? (
                      <Check className="h-4 w-4 shrink-0 text-emerald-500" />
                    ) : (
                      <X className="h-4 w-4 shrink-0 text-rose-400" />
                    )}
                    <span className="text-[var(--ink)]">
                      {readiness.pricedVariantCount} varian dengan harga
                    </span>
                  </div>
                  {readiness.issues.length > 0 && (
                    <div className="rounded-lg border border-amber-200 bg-amber-50 p-3">
                      {readiness.issues.map((issue: string, i: number) => (
                        <p key={i} className="text-xs text-amber-700">{issue}</p>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Action */}
          <div className="flex items-center gap-3">
            {isOpen ? (
              <button
                type="button"
                onClick={() => handleToggle(false)}
                disabled={busy}
                className="inline-flex min-h-10 items-center gap-2 rounded-xl border border-rose-200 bg-rose-50 px-4 text-sm font-bold text-rose-700 hover:bg-rose-100 disabled:opacity-50"
              >
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                Tutup Permintaan Pesanan
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(true)}
                  disabled={busy || !readiness?.ready}
                  className="inline-flex min-h-10 items-center gap-2 rounded-xl bg-emerald-600 px-4 text-sm font-bold text-white hover:bg-emerald-700 disabled:opacity-40"
                >
                  {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : null}
                  Buka Permintaan Pesanan
                </button>
                {!readiness?.ready && (
                  <span className="text-[11px] text-[var(--ink-muted)]">
                    Lengkapi semua persyaratan di atas
                  </span>
                )}
              </>
            )}
          </div>

          {/* Confirmation dialog */}
          {confirmOpen && (
            <div className="rounded-xl border border-amber-200 bg-amber-50 p-4">
              <p className="text-sm font-bold text-amber-800">Konfirmasi</p>
              <p className="mt-1 text-xs text-amber-700">
                Setelah dibuka, member dapat mengirim permintaan pesanan merch. Fitur pembayaran dan pengiriman masih belum tersedia.
              </p>
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  onClick={() => handleToggle(true)}
                  disabled={busy}
                  className="inline-flex min-h-9 items-center rounded-lg bg-emerald-600 px-3 text-xs font-bold text-white hover:bg-emerald-700 disabled:opacity-50"
                >
                  {busy ? "Membuka..." : "Ya, Buka"}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmOpen(false)}
                  disabled={busy}
                  className="inline-flex min-h-9 items-center rounded-lg border border-[var(--line)] px-3 text-xs font-semibold text-[var(--ink-secondary)] hover:bg-[var(--surface-frame)] disabled:opacity-50"
                >
                  Batal
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
