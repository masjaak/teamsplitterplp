import { useMemo } from "react";
import { AlertTriangle, Trash2, Crown } from "lucide-react";
import type { Player } from "@/lib/players";
import { findPossibleDuplicates } from "@/lib/duplicate-detection";

/**
 * Admin pre-split check: surfaces players whose NICKNAMES look alike (likely
 * one person registered twice, e.g. solo + added to a team with a tweaked
 * nick). Review-only — the admin removes the real duplicate; genuinely
 * different people (4 different "Reza") are never auto-merged.
 */
export function DuplicateReviewPanel({
  players,
  onRemove,
}: {
  players: Player[];
  onRemove: (p: Player) => void;
}) {
  const pairs = useMemo(() => findPossibleDuplicates(players), [players]);
  if (pairs.length === 0) return null;

  const where = (p: Player) =>
    (p.registered_team_name ?? "").trim()
      ? `Tim ${p.registered_team_name}`
      : (p.team_name ?? "").trim()
        ? `Tim ${p.team_name}`
        : "Solo";

  return (
    <section className="mb-6 rounded-2xl border border-amber-300/70 bg-amber-50 p-4">
      <div className="flex items-center gap-2 text-amber-900">
        <AlertTriangle className="h-4 w-4" />
        <h3 className="text-sm font-semibold">Potensi Duplikat ({pairs.length})</h3>
      </div>
      <p className="mt-1 text-xs leading-relaxed text-amber-800">
        Nickname mirip — kemungkinan 1 orang daftar 2x (mis. solo + ditambahin
        ke tim dengan nick beda tipis). Kalau beneran beda orang, biarin. Kalau
        dobel, hapus salah satu.
      </p>
      <ul className="mt-3 space-y-2">
        {pairs.map((pair, i) => (
          <li key={i} className="rounded-xl border border-amber-200 bg-white/70 p-3">
            <p className="mb-2 text-[11px] font-medium tracking-wider text-amber-700 uppercase">
              {pair.reason}
            </p>
            <div className="grid gap-2 sm:grid-cols-2">
              {[pair.a, pair.b].map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-[var(--line)] bg-[var(--surface)] px-3 py-2"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-1 text-sm font-semibold text-[var(--ink)]">
                      {p.is_captain && <Crown className="h-3 w-3 shrink-0 text-amber-500" />}
                      <span className="truncate">{p.nickname}</span>
                    </div>
                    <div className="truncate text-xs text-[var(--ink-muted)]">
                      {p.name} · {where(p)}
                    </div>
                  </div>
                  <button
                    onClick={() => onRemove(p)}
                    className="soft-button-secondary inline-flex shrink-0 items-center gap-1 !px-2.5 !py-1 text-xs text-destructive"
                  >
                    <Trash2 className="h-3.5 w-3.5" /> Hapus
                  </button>
                </div>
              ))}
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
