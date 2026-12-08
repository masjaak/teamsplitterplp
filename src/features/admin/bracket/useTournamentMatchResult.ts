import { useEffect, useMemo, useState } from "react";
import { toast } from "sonner";
import { extractErrorMessage } from "@/lib/errors";
import {
  correctTournamentMatchResult,
  previewTournamentMatchCorrection,
  updateTournamentMatchResult,
  type TournamentMatchCorrectionPreview,
} from "@/lib/tournaments";

export type ResultEditorMatch = {
  _id: string;
  matchKey: string;
  matchNumber: number;
  round: number;
  bracketSection?: string;
  nextMatchKey?: string;
  status: string;
  bestOf: number;
  participantAId?: string;
  participantBId?: string;
  scoreA?: number;
  scoreB?: number;
  winnerParticipantId?: string;
  resultRevision?: number;
  killDiffA?: number;
  killDiffB?: number;
  scheduledAt?: number;
  scoreCapability?: {
    canEditScore: boolean;
    canCorrectScore: boolean;
    reason?: string;
  };
};

type ScoreValidation =
  { valid: true; scoreA: number; scoreB: number } | { valid: false; message: string };

export function validateBestOfResult(
  bestOf: number,
  scoreA: string,
  scoreB: string,
): ScoreValidation {
  if (!Number.isInteger(bestOf) || bestOf < 1) {
    return { valid: false, message: "Format best-of tidak valid." };
  }
  const a = Number(scoreA);
  const b = Number(scoreB);
  if (
    !scoreA.trim() ||
    !scoreB.trim() ||
    !Number.isInteger(a) ||
    !Number.isInteger(b) ||
    a < 0 ||
    b < 0
  ) {
    return { valid: false, message: "Masukkan score bilangan bulat non-negatif." };
  }
  if (a === b) return { valid: false, message: "Hasil pertandingan tidak boleh seri." };
  const winsNeeded = Math.ceil(bestOf / 2);
  if (Math.max(a, b) !== winsNeeded) {
    return { valid: false, message: `Pemenang BO${bestOf} harus mencapai ${winsNeeded} game.` };
  }
  return { valid: true, scoreA: a, scoreB: b };
}

export function useTournamentMatchResult(match: ResultEditorMatch, onSaved: () => void) {
  const [scoreA, setScoreA] = useState(String(match.scoreA ?? 0));
  const [scoreB, setScoreB] = useState(String(match.scoreB ?? 0));
  const [reason, setReason] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [impact, setImpact] = useState<TournamentMatchCorrectionPreview | null>(null);
  const validation = useMemo(
    () => validateBestOfResult(match.bestOf, scoreA, scoreB),
    [match.bestOf, scoreA, scoreB],
  );
  const isCorrection = match.status === "finished";
  const isResetUnavailable = ["conditional", "not_required"].includes(match.status);
  const canSubmit =
    !isResetUnavailable &&
    Boolean(
      isCorrection ? match.scoreCapability?.canCorrectScore : match.scoreCapability?.canEditScore,
    );

  useEffect(() => {
    setScoreA(String(match.scoreA ?? 0));
    setScoreB(String(match.scoreB ?? 0));
    setReason("");
    setConfirming(false);
    setBusy(false);
    setError(null);
    setImpact(null);
  }, [match._id, match.scoreA, match.scoreB, match.resultRevision]);

  function setDraftScoreA(value: string) {
    setScoreA(value);
    setImpact(null);
  }

  function setDraftScoreB(value: string) {
    setScoreB(value);
    setImpact(null);
  }

  async function review() {
    setError(null);
    if (!canSubmit) {
      setError(match.scoreCapability?.reason ?? "Hasil pertandingan belum dapat diubah.");
      return;
    }
    if (!validation.valid) {
      setError(validation.message);
      return;
    }
    if (isCorrection && !reason.trim()) {
      setError("Alasan koreksi wajib diisi.");
      return;
    }

    const winnerId =
      validation.scoreA > validation.scoreB ? match.participantAId : match.participantBId;
    const needsResetImpact =
      isCorrection &&
      match.nextMatchKey === "de-gf-reset" &&
      winnerId !== match.winnerParticipantId;
    if (needsResetImpact) {
      setBusy(true);
      try {
        const preview = await previewTournamentMatchCorrection({
          matchId: match._id,
          scoreA: validation.scoreA,
          scoreB: validation.scoreB,
        });
        if (!preview.canApply) {
          setError(preview.reason ?? "Koreksi Grand Final diblokir.");
          return;
        }
        setImpact(preview);
      } catch (cause) {
        setError(extractErrorMessage(cause, "Gagal memeriksa dampak koreksi."));
        return;
      } finally {
        setBusy(false);
      }
    }
    setConfirming(true);
  }

  async function confirm() {
    if (!validation.valid || !canSubmit || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (isCorrection) {
        await correctTournamentMatchResult(match._id, validation.scoreA, validation.scoreB, {
          reason: reason.trim(),
          expectedResultRevision: match.resultRevision ?? 0,
          ...(impact
            ? {
                expectedRevision: impact.expectedRevision,
                previewFingerprint: impact.fingerprint,
                confirmResetImpact: true,
              }
            : {}),
        });
      } else {
        const confirmEarlyStart =
          typeof match.scheduledAt === "number" && match.scheduledAt > Date.now();
        await updateTournamentMatchResult(
          match._id,
          validation.scoreA,
          validation.scoreB,
          confirmEarlyStart || undefined,
          match.resultRevision ?? 0,
        );
      }
      toast.success(isCorrection ? "Koreksi hasil disimpan." : "Hasil pertandingan disimpan.");
      onSaved();
    } catch (cause) {
      setError(extractErrorMessage(cause, "Gagal menyimpan hasil pertandingan."));
    } finally {
      setBusy(false);
    }
  }

  function returnToEdit() {
    setConfirming(false);
    setImpact(null);
    setError(null);
  }

  return {
    scoreA,
    scoreB,
    reason,
    setReason,
    setScoreA: setDraftScoreA,
    setScoreB: setDraftScoreB,
    validation,
    isCorrection,
    isResetUnavailable,
    canSubmit,
    confirming,
    busy,
    error,
    impact,
    review,
    confirm,
    returnToEdit,
  };
}
