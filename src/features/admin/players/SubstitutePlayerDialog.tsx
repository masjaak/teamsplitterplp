import { useEffect, useMemo, useState } from "react";
import { SoftSelect, SoftSelectItem } from "@/components/ui/soft-select";
import { isExcludedFromActive } from "@/lib/player-status";
import { listEligibleSubstitutes, type Player } from "@/lib/players";
import { DialogField } from "./DialogField";

// Admin Ganti Pemain (substitute) modal. Lists eligible reserve
// players (valid, active-eligible status, no team_name) so admin
// can pick one to slot into the outgoing player's team. Outgoing's
// teamName + assignedRole are inherited by incoming server-side.
//
// Dropdowns use SoftSelect (project standard — never a native OS
// picker). Server-side validation in convex/substitute_guard.ts
// (12 specs) guards the same rules even if the client UI is bypassed.
export function SubstitutePlayerDialog({
  outgoing,
  allPlayers,
  roomCode,
  onCancel,
  onConfirm,
}: {
  outgoing: Player;
  allPlayers: Player[];
  /** Used as a hint only — server-side query is the source of truth. */
  roomCode: string;
  onCancel: () => void;
  onConfirm: (incoming: Player, outgoingStatus: "Batal" | "No-show") => void;
}) {
  const [incomingId, setIncomingId] = useState<string | "">("");
  const [outStatus, setOutStatus] = useState<"Batal" | "No-show">("Batal");
  // Server-computed eligible substitutes. Includes:
  //   - true reserves (no team_name)
  //   - players whose team has no remaining Upcoming matches
  // Fetched once on mount; the substitutePlayer mutation re-validates.
  const [serverCandidates, setServerCandidates] = useState<Player[] | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    setServerCandidates(null);
    setLoadError(null);
    (async () => {
      try {
        const list = await listEligibleSubstitutes(outgoing.id);
        if (!cancelled) setServerCandidates(list);
      } catch (err) {
        if (!cancelled) {
          setLoadError(err instanceof Error ? err.message : "Gagal memuat daftar pengganti");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [outgoing.id]);

  // Fallback path: while the server query is in-flight, derive a
  // local candidate list from `allPlayers` so the modal isn't blank.
  // Local fallback is conservative (only valid + active-eligible
  // status + not the outgoing player); it does NOT exclude players
  // who are still in active teams. The server query replaces this
  // as soon as it returns.
  const localFallback = useMemo(() => {
    return allPlayers.filter((p) => {
      if (p.id === outgoing.id) return false;
      if (!p.is_valid) return false;
      if (isExcludedFromActive(p.status)) return false;
      return true;
    });
  }, [allPlayers, outgoing.id]);

  const candidates = serverCandidates ?? localFallback;
  // Marker so the empty-state text reflects whether the server has
  // responded yet.
  const isLoading = serverCandidates === null && !loadError;
  // Suppress unused-prop warning; roomCode is kept as a hint that may
  // be used in future client-side fallback paths.
  void roomCode;

  const incoming = candidates.find((p) => p.id === incomingId) ?? null;
  const canSubmit = !!incoming;

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/40 p-0 md:items-center md:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="w-full max-w-md rounded-t-2xl bg-card p-5 md:rounded-2xl">
        <h3 className="text-lg font-semibold">Ganti Pemain</h3>
        <p className="mt-2 text-sm text-muted-foreground">
          Pilih pengganti untuk menggantikan{" "}
          <strong className="text-foreground">{outgoing.nickname}</strong>
          {outgoing.team_name ? (
            <>
              {" "}
              di team <strong className="text-foreground">{outgoing.team_name}</strong>
            </>
          ) : null}
          {outgoing.assigned_role ? (
            <>
              . Role akan mengikuti slot lama:{" "}
              <strong className="text-foreground">{outgoing.assigned_role}</strong>.
            </>
          ) : (
            "."
          )}
        </p>
        <p className="mt-1 text-xs text-muted-foreground">
          Pilih player yang belum masuk roster aktif (cadangan, atau dari team yang sudah
          tereliminasi).
        </p>
        {loadError ? (
          <p className="mt-2 rounded-md bg-amber-50 p-2 text-xs text-amber-900 dark:bg-amber-950 dark:text-amber-100">
            Gagal load daftar dari server: {loadError}. Menampilkan fallback lokal — server tetap
            akan validasi pada saat submit.
          </p>
        ) : null}

        <div className="mt-4 space-y-3">
          <DialogField label="Pengganti">
            <SoftSelect
              value={incomingId || undefined}
              onValueChange={(v) => setIncomingId(v)}
              placeholder={
                isLoading
                  ? "Memuat daftar pengganti..."
                  : candidates.length === 0
                    ? "Tidak ada pengganti eligible"
                    : `Pilih pengganti (${candidates.length} eligible)`
              }
              disabled={candidates.length === 0}
            >
              {candidates.map((c) => {
                const parts = [
                  c.nickname || c.name || "(tanpa nickname)",
                  c.name && c.name !== c.nickname ? c.name : null,
                  c.status || null,
                  c.assigned_role || c.main_role || null,
                  c.team_name ? `ex-${c.team_name}` : "Cadangan",
                ].filter((x): x is string => Boolean(x));
                return (
                  <SoftSelectItem key={c.id} value={c.id}>
                    {parts.join(" · ")}
                  </SoftSelectItem>
                );
              })}
            </SoftSelect>
          </DialogField>
          <DialogField label="Status pemain lama">
            <SoftSelect
              value={outStatus}
              onValueChange={(v) => setOutStatus(v as "Batal" | "No-show")}
            >
              <SoftSelectItem value="Batal">Batal</SoftSelectItem>
              <SoftSelectItem value="No-show">No-show</SoftSelectItem>
            </SoftSelect>
          </DialogField>
        </div>

        <div className="mt-5 flex justify-end gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-lg border border-border bg-card px-4 py-2 text-sm"
          >
            Batal
          </button>
          <button
            type="button"
            onClick={() => incoming && onConfirm(incoming, outStatus)}
            disabled={!canSubmit}
            className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-semibold text-white hover:bg-amber-700 disabled:cursor-not-allowed disabled:opacity-50"
          >
            Konfirmasi Ganti
          </button>
        </div>
      </div>
    </div>
  );
}
