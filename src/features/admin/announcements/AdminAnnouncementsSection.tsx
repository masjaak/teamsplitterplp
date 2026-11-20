import { useEffect, useState } from "react";
import { useQuery } from "convex/react";
import { useQuery as useTanstackQuery, useQueryClient } from "@tanstack/react-query";
import { anyApi } from "convex/server";
import { Lock, Unlock, Wrench } from "lucide-react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  fetchMabarSettingsHttp,
  fetchSupabaseDevPortalSettings,
  setPortalStatus,
} from "@/lib/mabar-settings";
import { useSupabaseDevPortalStatus, type SupabaseDevRoomsEnv } from "@/lib/plp-supabase-dev-config";
import { SUPABASE_DEV_PORTAL_STATUS_QUERY_KEY } from "@/lib/plp-supabase-public-portal";
import {
  PORTAL_DEFAULT_SUBTITLE,
  PORTAL_DEFAULT_TITLE,
  type PortalSettingsLike,
} from "@/lib/portal-gate";

export function AdminAnnouncementsSection() {
  const portalEnv: SupabaseDevRoomsEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_PLP_SUPABASE_PORTAL_STATUS: import.meta.env.VITE_PLP_SUPABASE_PORTAL_STATUS as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
  const supabasePortalMode = useSupabaseDevPortalStatus(portalEnv);
  const queryClient = useQueryClient();
  const convexSettings = useQuery(anyApi.settings.getSettings, supabasePortalMode ? "skip" : {}) as
    | (PortalSettingsLike & { _id?: string })
    | null
    | undefined;
  const supabaseSettings = useTanstackQuery({
    queryKey: ["plp", "staging", "supabase-dev", "adminPortalSettings"],
    queryFn: fetchSupabaseDevPortalSettings,
    enabled: supabasePortalMode,
    retry: false,
  });
  if (supabasePortalMode && supabaseSettings.isError) throw supabaseSettings.error;
  const settings = supabasePortalMode ? supabaseSettings.data : convexSettings;
  const [manualSettings, setManualSettings] = useState<
    (PortalSettingsLike & { _id?: string }) | null | undefined
  >();
  const [draftMessage, setDraftMessage] = useState<string>("");
  const [draftSubtext, setDraftSubtext] = useState<string>("");
  const [busy, setBusy] = useState<"open" | "maintenance" | null>(null);
  const [touched, setTouched] = useState(false);
  const displayedSettings = settings ?? manualSettings;

  useEffect(() => {
    if (supabasePortalMode) {
      setManualSettings(undefined);
      return;
    }
    if (settings !== undefined) {
      setManualSettings(undefined);
      return;
    }
    const t = window.setTimeout(() => {
      fetchMabarSettingsHttp()
        .then((s) => setManualSettings(s as PortalSettingsLike & { _id?: string }))
        .catch(() => {
          setManualSettings(null);
        });
    }, 150);
    return () => window.clearTimeout(t);
  }, [settings, supabasePortalMode]);

  // Hydrate draft fields from settings on first arrival, but DON'T
  // overwrite user input mid-typing (admin might be editing the message
  // while a Convex update arrives).
  useEffect(() => {
    if (touched || !displayedSettings) return;
    setDraftMessage(displayedSettings.portalMessage ?? "");
    setDraftSubtext(displayedSettings.portalSubtext ?? "");
  }, [displayedSettings, touched]);

  const isMaintenance = displayedSettings?.portalStatus === "maintenance";
  const canEdit = displayedSettings !== undefined && displayedSettings !== null;

  async function applyStatus(status: "open" | "maintenance") {
    if (!displayedSettings || !displayedSettings._id) return;
    setBusy(status);
    try {
      await setPortalStatus({
        id: displayedSettings._id,
        status,
        message: status === "maintenance" ? draftMessage : undefined,
        subtext: status === "maintenance" ? draftSubtext : undefined,
      });
      if (supabasePortalMode) {
        void queryClient.invalidateQueries({ queryKey: ["plp", "staging", "supabase-dev", "adminPortalSettings"] });
        void queryClient.invalidateQueries({ queryKey: SUPABASE_DEV_PORTAL_STATUS_QUERY_KEY });
      }
      toast.success(
        status === "maintenance"
          ? "Portal ditutup. Seluruh app PLP nge-block buat member & public."
          : "Portal dibuka. Member & public bisa akses app PLP lagi.",
      );
    } catch (err) {
      toast.error(extractErrorMessage(err, "Gagal ubah status portal."));
    } finally {
      setBusy(null);
    }
  }

  return (
    <section className="mb-6">
      <div
        className={`soft-card overflow-hidden p-5 sm:p-6 ${
          isMaintenance ? "ring-1 ring-red-500/40" : ""
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <div
              className={`inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-xl ${
                isMaintenance ? "bg-red-500/15 text-red-700" : "bg-emerald-500/15 text-emerald-700"
              }`}
            >
              {isMaintenance ? (
                <Wrench className="h-5 w-5" aria-hidden />
              ) : (
                <Unlock className="h-5 w-5" aria-hidden />
              )}
            </div>
            <div className="min-w-0">
              <p className="eyebrow">Portal · Global Access</p>
              <h2 className="text-lg font-semibold text-[var(--ink)]">
                {isMaintenance ? "Portal Closed" : "Portal Open"}
              </h2>
              <p className="mt-1 text-sm text-[var(--ink-secondary)]">
                {isMaintenance
                  ? "App PLP sedang ditutup sementara untuk member dan public. Admin tetap bisa akses dashboard."
                  : "Portal mengatur akses seluruh app PLP untuk member dan public, sesuai permission masing-masing."}
              </p>
            </div>
          </div>
          <span
            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold uppercase tracking-wider ${
              isMaintenance ? "bg-red-500/15 text-red-700" : "bg-emerald-500/15 text-emerald-700"
            }`}
          >
            <span
              className={`h-1.5 w-1.5 rounded-full ${
                isMaintenance ? "bg-red-500" : "bg-emerald-500"
              }`}
            />
            {isMaintenance ? "Maintenance" : "Open"}
          </span>
        </div>

        {/* Message editor — visible always so admin can prepare copy
            before flipping. Saved together with the toggle. */}
        <div className="mt-5 grid gap-3 sm:grid-cols-2">
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Judul (max 120)
            </span>
            <input
              className="soft-input"
              placeholder={PORTAL_DEFAULT_TITLE}
              maxLength={120}
              value={draftMessage}
              onChange={(e) => {
                setDraftMessage(e.target.value);
                setTouched(true);
              }}
            />
          </label>
          <label className="text-sm">
            <span className="mb-1 block text-xs font-semibold tracking-wider text-[var(--ink-muted)] uppercase">
              Subtitle (max 240)
            </span>
            <input
              className="soft-input"
              placeholder={PORTAL_DEFAULT_SUBTITLE}
              maxLength={240}
              value={draftSubtext}
              onChange={(e) => {
                setDraftSubtext(e.target.value);
                setTouched(true);
              }}
            />
          </label>
        </div>
        <p className="mt-2 text-xs text-[var(--ink-muted)]">
          Kosongin = pakai pesan default ala bapak-bapak.
        </p>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {!isMaintenance ? (
            <button
              type="button"
              onClick={() => void applyStatus("maintenance")}
              disabled={busy !== null || !canEdit}
              className="soft-button-primary inline-flex items-center gap-2 !bg-red-600 !border-red-600 hover:!bg-red-700 hover:!border-red-700"
            >
              <Lock className="h-4 w-4" aria-hidden />
              {busy === "maintenance" ? "Menutup…" : "Tutup Portal"}
            </button>
          ) : (
            <button
              type="button"
              onClick={() => void applyStatus("open")}
              disabled={busy !== null || !canEdit}
              className="soft-button-primary inline-flex items-center gap-2 !bg-emerald-600 !border-emerald-600 hover:!bg-emerald-700 hover:!border-emerald-700"
            >
              <Unlock className="h-4 w-4" aria-hidden />
              {busy === "open" ? "Membuka…" : "Buka Portal"}
            </button>
          )}
          {isMaintenance && touched && (
            <button
              type="button"
              onClick={() => void applyStatus("maintenance")}
              disabled={busy !== null || !canEdit}
              className="soft-button-secondary inline-flex items-center gap-2"
              title="Re-apply with the edited message"
            >
              {busy === "maintenance" ? "Update…" : "Update Pesan"}
            </button>
          )}
        </div>
      </div>
    </section>
  );
}
