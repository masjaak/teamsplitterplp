// /turnamen — public tournament listing. Uses publicTournamentList
// (public-safe: title/status/match label/champion only; no room codes,
// no member or admin data). Empty state when no tournaments exist.

import { createFileRoute, Link } from "@tanstack/react-router";
import { Trophy } from "lucide-react";
import { useSlowLoading } from "@/lib/use-slow-loading";
import { usePublicRpc } from "@/features/landing/landingPublicApi";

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
  const { data: list, error } = usePublicRpc<Tournament[]>("plp_public_tournament_list_v1");
  const loading = list === undefined && !error;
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

        {error && (
          <div
            role="alert"
            className="soft-card p-8 text-center text-sm text-[var(--ink-secondary)]"
          >
            Data turnamen belum bisa dimuat. Coba lagi sebentar, pak.
          </div>
        )}

        {!loading && !error && items.length === 0 && (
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
