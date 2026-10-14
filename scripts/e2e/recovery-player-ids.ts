const MAX_RECOVERY_PLAYER_IDS = 512;

export function parseRecoveryPlayerIds(value: string): string[] {
  let parsed: unknown;
  try {
    parsed = JSON.parse(value);
  } catch {
    throw new Error("Recovery player IDs must be a JSON array.");
  }

  if (
    !Array.isArray(parsed) ||
    parsed.length > MAX_RECOVERY_PLAYER_IDS ||
    parsed.some((id) => typeof id !== "string" || id.trim() !== id || id.length === 0)
  ) {
    throw new Error("Recovery player IDs are malformed or exceed the cleanup bound.");
  }
  if (new Set(parsed).size !== parsed.length) {
    throw new Error("Recovery player IDs must be unique.");
  }

  return parsed;
}
