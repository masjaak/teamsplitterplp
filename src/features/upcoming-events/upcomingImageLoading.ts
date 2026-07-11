export type UpcomingImageLoadState = { loadedIndexes: number[] };

export type UpcomingImageLoadEvent = {
  type: "slide_selected";
  index: number;
  slideCount: number;
};

export function initialUpcomingImageLoadState(slideCount: number): UpcomingImageLoadState {
  return { loadedIndexes: slideCount > 0 ? [0] : [] };
}

export function transitionUpcomingImageLoad(
  state: UpcomingImageLoadState,
  event: UpcomingImageLoadEvent,
): UpcomingImageLoadState {
  if (!Number.isInteger(event.index) || event.index < 0 || event.index >= event.slideCount) {
    throw new Error("Invalid Upcoming Event slide index.");
  }
  if (state.loadedIndexes.includes(event.index)) return state;
  return { loadedIndexes: [...state.loadedIndexes, event.index].sort((a, b) => a - b) };
}
