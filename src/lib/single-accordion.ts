// Single-open accordion state machine.
//
// Used by Daftar Player on the public room page so only one team's
// roster is expanded at a time on mobile — prevents the page from
// becoming a long scroll when there are many teams.
//
// See `single-accordion.test.ts` for the documented state diagram.

/**
 * Compute the next expandedId given the current state and the row the
 * user just clicked.
 *
 * - null + click(X) → X        (open it)
 * - X    + click(X) → null     (toggle off)
 * - X    + click(Y) → Y        (switch)
 * - any  + click(null) → null  (programmatic close)
 */
export function nextExpandedId(
  current: string | null,
  clicked: string | null,
): string | null {
  if (clicked === null) return null;
  if (current === clicked) return null;
  return clicked;
}
