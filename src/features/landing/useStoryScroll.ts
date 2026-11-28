import { useEffect, useRef, useState } from "react";
import {
  rebaseStoryProgress,
  storyIndex,
  storyTravel,
  type ManualStoryAnchor,
} from "./photoStoryProgress";

/** Normal flow -> pinned -> released follows physical scroll in either direction.
 * Reduced motion keeps normal flow and manual selection; no input is captured. */
export function useStoryScroll(count: number, onSelect: (index: number) => void, travelScale = 1) {
  const track = useRef<HTMLDivElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const anchor = useRef<ManualStoryAnchor | undefined>(undefined);
  const active = useRef(-1);
  const selectCallback = useRef(onSelect);
  selectCallback.current = onSelect;
  const [enhanced, setEnhanced] = useState(false);

  useEffect(() => {
    active.current = -1;
    anchor.current = undefined;
    if (!count) {
      setEnhanced(false);
      return;
    }
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    let frame = 0;
    const read = () => {
      frame = 0;
      if (!track.current || !stage.current) return;
      const height = stage.current.getBoundingClientRect().height;
      const travel = storyTravel(count, height) * travelScale;
      track.current.style.setProperty("--plp-story-stage-height", `${height}px`);
      track.current.style.setProperty("--plp-story-travel", `${travel}px`);
      const enabled = !preference.matches && height <= window.innerHeight + 1;
      setEnhanced(enabled);
      if (!enabled) return;
      const raw = -track.current.getBoundingClientRect().top / Math.max(1, travel);
      if ((raw < 0 || raw > 1) && anchor.current) return;
      const index = storyIndex(rebaseStoryProgress(raw, anchor.current), count);
      if (index !== active.current) {
        active.current = index;
        selectCallback.current(index);
      }
    };
    const schedule = () => {
      if (!frame) frame = requestAnimationFrame(read);
    };
    const observer =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(schedule);
    if (stage.current) observer?.observe(stage.current);
    window.addEventListener("scroll", schedule, { passive: true });
    window.addEventListener("resize", schedule);
    preference.addEventListener("change", schedule);
    schedule();
    return () => {
      cancelAnimationFrame(frame);
      observer?.disconnect();
      window.removeEventListener("scroll", schedule);
      window.removeEventListener("resize", schedule);
      preference.removeEventListener("change", schedule);
    };
  }, [count, travelScale]);

  const select = (index: number) => {
    if (!Number.isInteger(index) || index < 0 || index >= count) return;
    const height = stage.current?.getBoundingClientRect().height ?? window.innerHeight;
    const travel = storyTravel(count, height) * travelScale;
    const progress = track.current
      ? -track.current.getBoundingClientRect().top / Math.max(1, travel)
      : 0;
    anchor.current = {
      physical: Math.max(0, Math.min(1, progress)),
      selected: (index + 0.5) / count,
    };
    active.current = index;
    selectCallback.current(index);
  };
  return { track, stage, enhanced, select };
}
