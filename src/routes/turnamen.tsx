// /turnamen — public tournament listing. Uses publicTournamentList
// (public-safe: title/status/match label/champion only; no room codes,
// no member or admin data). Empty state when no tournaments exist.

import { createFileRoute, Link } from "@tanstack/react-router";
import { useQuery } from "convex/react";
import { useQuery as useTanStackQuery } from "@tanstack/react-query";
import {
  listSupabaseDevPublicTournamentCards,
  useSupabaseDevPublicTournamentCards,
} from "@/lib/plp-supabase-public-tournament-cards";
import { anyApi } from "convex/server";
import { Trophy } from "lucide-react";
import { useSlowLoading } from "@/lib/use-slow-loading";

export const Route = createFileRoute("/turnamen")({
  head: () => ({
    meta: [
      { title: "Turnamen PakLoginPak — Highlight dan Season Komunitas MLBB" },
      {
        name: "description",
        content:
          "Lihat turnamen internal PakLoginPak, highlight match, season, dan cerita seru komunitas Mobile Legends bapak-bapak.",
      },
      { property: "og:title", content: "Turnamen PakLoginPak" },
      { property: "og:description", content: "Turnamen internal & highlight komunitas MLBB PLP." },
      { property: "og:type", content: "website" },
      { property: "og:image", content: "/og-image.png" },
    ],
  }),
  component: TurnamenPage,
});

type Tournament = {
  id: string;
  title: string;
  status: string;
  matchLabel: string | null;
  timezoneLabel: string | null;
  champion: string | null;
  bracketStatus: string | null;
};

function TurnamenPage() {
  const supabaseEnv = {
    VITE_PLP_RUNTIME_ENVIRONMENT: import.meta.env.VITE_PLP_RUNTIME_ENVIRONMENT as string | undefined,
    VITE_PLP_BACKEND_SOURCE: import.meta.env.VITE_PLP_BACKEND_SOURCE as string | undefined,
    VITE_SUPABASE_URL: import.meta.env.VITE_SUPABASE_URL as string | undefined,
    VITE_SUPABASE_PUBLISHABLE_KEY: import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY as string | undefined,
  };
  const stagingSupabase = useSupabaseDevPublicTournamentCards(supabaseEnv);
  // Skip the Convex request entirely while the staging Supabase read is active.
  // Do not silently fall back to the old backend after a failed Supabase request.
  const convexList = useQuery(
    anyApi.publicContent.publicTournamentList,
    stagingSupabase ? "skip" : {},
  ) as Tournament[] | undefined;
  const supabaseList = useTanStackQuery({
    queryKey: ["plp", "staging", "supabase-dev", "publicTournamentList"],
    queryFn: () => listSupabaseDevPublicTournamentCards(supabaseEnv),
    enabled: stagingSupabase,
    retry: false,
    staleTime: 30_000,
  });
  const list: Tournament[] | undefined =
    stagingSupabase ? supabaseList.data : convexList;
  const loading = stagingSupabase ? supabaseList.isPending : list === undefined;
  const failed = stagingSupabase && supabaseList.isError;
  const slowLoading = useSlowLoading(loading);
  const items = list ?? [];

  return (
    <main className="page-shell calm">
      <div className="page-frame mx-auto max-w-2xl space-y-6 py-10">
        <header>
          <p className="eyebrow">Turnamen Internal PLP</p>
          <h1 className="hero-display-md mt-1">Serius pas match, santai setelahnya</h1>
        </header>

        {loading && slowLoading && (
          <p className="text-sm text-[var(--ink-muted)]">Memuat turnamen…</p>
        )}

        {failed && (
          <div role="alert" className="soft-card p-6 text-sm text-[var(--ink-secondary)]">
            Data turnamen belum tersedia di staging Supabase. Periksa konfigurasi dan akses RLS.
          </div>
        )}

        {!failed && !loading && items.length === 0 && (
          <div className="soft-card p-8 text-center text-sm text-[var(--ink-secondary)]">
            Belum ada turnamen yang bisa ditampilkan. Pantau terus, pak.
          </div>
        )}

        {items.length > 0 && (
          <div className="space-y-3">
            {items.map((t) => (
              <div key={t.id} className="soft-card flex items-center justify-between gap-3 p-5">
                <div className="min-w-0">
                  <p className="truncate text-base font-bold text-[var(--ink)]">{t.title}</p>
                  <p className="mt-0.5 text-xs text-[var(--ink-muted)]">
                    {t.status}
                    {t.matchLabel ? ` · ${t.matchLabel}` : ""}
                    {t.timezoneLabel ? ` ${t.timezoneLabel}` : ""}
                  </p>
                </div>
                {t.champion && (
                  <div className="flex shrink-0 items-center gap-1.5 rounded-full bg-amber-500/15 px-3 py-1 text-xs font-semibold text-amber-700">
                    <Trophy className="h-3.5 w-3.5" /> {t.champion}
                  </div>
                )}
              </div>
            ))}
          </div>
        )}

        <Link to="/" className="soft-button-secondary inline-flex">
          Kembali ke Beranda
        </Link>
      </div>
    </main>
  );
}
