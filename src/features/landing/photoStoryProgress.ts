export type ManualStoryAnchor = { physical: number; selected: number };
const clamp = (value: number) => Math.max(0, Math.min(1, value));

export function rebaseStoryProgress(progress: number, anchor?: ManualStoryAnchor) {
  const p = clamp(progress);
  if (!anchor) return p;
  if (p === anchor.physical) return anchor.selected;
  return p < anchor.physical
    ? (anchor.selected * p) / Math.max(Number.EPSILON, anchor.physical)
    : anchor.selected +
        ((1 - anchor.selected) * (p - anchor.physical)) /
          Math.max(Number.EPSILON, 1 - anchor.physical);
}

export function storyIndex(progress: number, count: number) {
  if (!count) return -1;
  return Math.min(count - 1, Math.floor(clamp(progress) * count));
}

export function storyTravel(count: number, stageHeight: number) {
  return Math.max(0, count) * Math.max(0, stageHeight);
}
