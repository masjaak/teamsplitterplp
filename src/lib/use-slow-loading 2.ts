import { useEffect, useState } from "react";

/**
 * Returns `true` after `active` has stayed true for `delayMs`.
 * Resets back to `false` as soon as `active` clears.
 */
export function useSlowLoading(active: boolean, delayMs = 3000): boolean {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!active) {
      setSlow(false);
      return;
    }
    const t = window.setTimeout(() => setSlow(true), delayMs);
    return () => window.clearTimeout(t);
  }, [active, delayMs]);

  return slow;
}
