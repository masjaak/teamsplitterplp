// Pure bracket-seeding helpers for the Tournament Builder (Phase 8.1).
//
// `seedPositions(B)` returns the standard single-elimination seed order for a
// power-of-two bracket of size B: the value at index p is the seed (1..B) that
// occupies seat p. R1 match i pairs seats 2i and 2i+1, so each match pairs
// seed s with seed (B+1-s) — i.e. 1 vs B, 2 vs B-1, …
//
// This is what lets BYEs (assigned to the lowest seeds) always pair against a
// top seed: for nearest-power-of-two expansion B/2 < N <= B, the bye count
// (B-N) is < B/2, so every match has at most one bye → no BYE-vs-BYE.

/** Smallest power of two >= n (min 1). */
export function nextPow2(n: number): number {
  let p = 1;
  while (p < n) p *= 2;
  return p;
}

export function isPow2(n: number): boolean {
  return n >= 1 && (n & (n - 1)) === 0;
}

/** Standard seed order for a power-of-two bracket of size B. */
export function seedPositions(B: number): number[] {
  if (!isPow2(B) || B < 2) throw new Error("seedPositions requires a power of two >= 2.");
  let pots = [1, 2];
  while (pots.length < B) {
    const sum = pots.length * 2 + 1; // pairs in this expansion sum to `sum`
    const next: number[] = [];
    for (const p of pots) {
      next.push(p);
      next.push(sum - p);
    }
    pots = next;
  }
  return pots;
}
