// Client mirror of convex/tournament_kill_diff_handlers.ts validateKillDiffPair; the server stays authoritative.

type KillDiffDraft =
  | { valid: true; killDiffA: number | null; killDiffB: number | null }
  | { valid: false; message: string };

function parse(text: string): number | null {
  const normalized = text.trim().replace(/^[−–]/, "-");
  if (!normalized) return null;
  return /^[+-]?\d+$/.test(normalized) ? Number(normalized) : Number.NaN;
}

export function validateKillDiffDraft(textA: string, textB: string): KillDiffDraft {
  const a = parse(textA);
  const b = parse(textB);
  if (a === null && b === null) return { valid: true, killDiffA: null, killDiffB: null };
  if (a === null || b === null) {
    return { valid: false, message: "Kill Diff kedua tim harus diisi, atau kosongkan keduanya." };
  }
  if (Number.isNaN(a) || Number.isNaN(b)) {
    return { valid: false, message: "Kill Diff harus bilangan bulat, misalnya +8 atau −8." };
  }
  if (a + b !== 0) {
    return {
      valid: false,
      message: `Kill Diff harus berlawanan: ${formatKillDiff(a)} berarti ${formatKillDiff(-a)}.`,
    };
  }
  return { valid: true, killDiffA: a, killDiffB: b };
}

export function formatKillDiff(value: number | undefined): string {
  if (value === undefined) return "";
  if (value > 0) return `+${value}`;
  return value < 0 ? `−${-value}` : "0";
}
