import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { extractErrorMessage } from "@/lib/errors";
import { setTournamentMatchKillDiff } from "@/lib/tournaments";
import { formatKillDiff, validateKillDiffDraft } from "@/lib/kill-diff";
import type { ResultEditorMatch } from "./useTournamentMatchResult";

/** Kill Diff for one finished group match; saved independently of the BO score. */
export function KillDiffEditor({
  match,
  names,
}: {
  match: ResultEditorMatch;
  names: { a: string; b: string };
}) {
  const stored = match.killDiffA !== undefined && match.killDiffB !== undefined;
  const [killDiffA, setKillDiffA] = useState(formatKillDiff(match.killDiffA));
  const [killDiffB, setKillDiffB] = useState(formatKillDiff(match.killDiffB));
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setKillDiffA(formatKillDiff(match.killDiffA));
    setKillDiffB(formatKillDiff(match.killDiffB));
    setReason("");
    setError(null);
  }, [match._id, match.killDiffA, match.killDiffB, match.resultRevision]);

  async function save() {
    const draft = validateKillDiffDraft(killDiffA, killDiffB);
    if (!draft.valid) {
      setError(draft.message);
      return;
    }
    if (stored && !reason.trim()) {
      setError("Alasan koreksi wajib diisi untuk mengubah Kill Diff yang tersimpan.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await setTournamentMatchKillDiff({
        matchId: match._id,
        killDiffA: draft.killDiffA,
        killDiffB: draft.killDiffB,
        expectedResultRevision: match.resultRevision ?? 0,
        reason: reason.trim() || undefined,
      });
      toast.success("Kill Diff disimpan.");
    } catch (cause) {
      setError(extractErrorMessage(cause, "Gagal menyimpan Kill Diff."));
    } finally {
      setBusy(false);
    }
  }

  return (
    <section aria-label="Kill Diff" className="space-y-3 border-t border-[var(--line)] pt-3">
      <div>
        <h3 className="text-sm font-semibold text-[var(--ink)]">Kill Diff</h3>
        <p className="text-xs text-[var(--ink-muted)]">
          Isi selisih kill tiap tim, contoh +8 dan −8. Kosong berarti belum diisi; 0 adalah nilai
          sah. Skor dan pemenang tidak berubah.
        </p>
      </div>
      <div className="grid grid-cols-[minmax(0,1fr)_5rem] items-center gap-x-3 gap-y-2">
        <label htmlFor="kill-diff-a" className="truncate text-sm font-semibold text-[var(--ink)]">
          {names.a}
        </label>
        <Input
          id="kill-diff-a"
          aria-label={`Kill Diff ${names.a}`}
          inputMode="text"
          placeholder="+8"
          value={killDiffA}
          onChange={(event) => setKillDiffA(event.target.value)}
          disabled={busy}
        />
        <label htmlFor="kill-diff-b" className="truncate text-sm font-semibold text-[var(--ink)]">
          {names.b}
        </label>
        <Input
          id="kill-diff-b"
          aria-label={`Kill Diff ${names.b}`}
          inputMode="text"
          placeholder="−8"
          value={killDiffB}
          onChange={(event) => setKillDiffB(event.target.value)}
          disabled={busy}
        />
      </div>
      {stored && (
        <Input
          aria-label="Alasan koreksi Kill Diff"
          value={reason}
          onChange={(event) => setReason(event.target.value)}
          placeholder="Alasan koreksi Kill Diff"
          maxLength={240}
          disabled={busy}
        />
      )}
      {error && (
        <p role="alert" className="text-sm text-[var(--danger)]">
          {error}
        </p>
      )}
      <div className="flex justify-end">
        <Button variant="outline" onClick={() => void save()} disabled={busy}>
          {busy ? "Menyimpan…" : "Simpan Kill Diff"}
        </Button>
      </div>
    </section>
  );
}
