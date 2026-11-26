import { portalFrame } from "./portalFrame";

export type HallPortalRuntime = {
  measure: () => void;
  render: (scrollY: number) => void;
  progress: (scrollY: number) => number;
  sceneProgressAtPortal: (progress: number, scrollY: number) => number;
  arrive: () => void;
  dispose: () => void;
};

export function getHallPortalLayout(
  prefersReducedMotion: boolean,
  height: number,
  webglState: string,
  scrollPastHero = false,
) {
  const reserved =
    !prefersReducedMotion &&
    height > 620 &&
    webglState !== "fallback" &&
    !(scrollPastHero && webglState !== "ready");
  return { reserved, enabled: reserved && webglState === "ready" };
}

export function getPortalSceneProgress(
  progress: number,
  enabled: boolean,
  scrollY: number,
  start: number,
  end: number,
) {
  return enabled && scrollY >= start && scrollY < end ? Math.min(0.9, progress) : progress;
}

export function mountHallPortal({
  hero,
  track,
  activity,
  world,
  reduced,
}: {
  hero: HTMLElement;
  track: HTMLElement;
  activity: HTMLElement;
  world: HTMLElement;
  reduced: () => boolean;
}): HallPortalRuntime {
  const listeners = new AbortController();
  const stage = hero.querySelector<HTMLElement>(".hero-sticky");
  let enabled = false;
  let start = 0;
  let end = 0;
  let travel = 1;
  let height = 0;
  let width = 0;
  let sectionHeight = 0;
  let heroTop = 0;
  let lastProgress = -1;
  let disposed = false;
  let reserved = false;

  function clear() {
    stage?.classList.remove("portal-hall-hold");
    activity.style.removeProperty("clip-path");
    activity.style.removeProperty("translate");
    activity.style.removeProperty("pointer-events");
    activity.classList.remove("portal-revealing");
    activity.inert = false;
  }

  function measure() {
    if (disposed) return;
    const previousEnabled = enabled;
    const previousEnd = end;
    const previousY = window.scrollY;
    clear();
    height = Math.max(1, window.innerHeight);
    width = Math.max(1, window.innerWidth);
    heroTop = hero.getBoundingClientRect().top + window.scrollY;
    const scrollPastHero = previousY >= heroTop + hero.offsetHeight;
    const layout = getHallPortalLayout(
      reduced(),
      height,
      world.dataset.webgl ?? "poster",
      scrollPastHero,
    );
    reserved = layout.reserved;
    enabled = layout.enabled;
    travel = height * (width <= 600 ? 0.55 : width < 960 ? 0.65 : 0.75);
    track.dataset.enabled = String(enabled);
    track.dataset.reserved = String(reserved);
    track.style.pointerEvents = enabled ? "none" : "auto";
    track.style.setProperty("--portal-vh", `${height}px`);
    track.style.setProperty("--portal-travel", `${travel}px`);
    activity.inert = reserved && !enabled;
    hero.dataset.portalEnabled = String(enabled);

    start = heroTop + hero.offsetHeight - height;
    end = enabled
      ? Math.round(start + travel)
      : activity.getBoundingClientRect().top + window.scrollY;
    sectionHeight = activity.offsetHeight;
    if (previousEnabled !== enabled && previousEnd > 0 && previousY >= previousEnd) {
      window.scrollTo({ top: previousY + end - previousEnd, behavior: "auto" });
    }
    lastProgress = -1;
  }

  function progress(scrollY: number) {
    return enabled ? Math.max(0, Math.min(1, (scrollY - start) / travel)) : 0;
  }

  function render(scrollY: number) {
    if (disposed) return;
    const p = enabled ? (scrollY >= end ? 1 : progress(scrollY)) : reserved ? 0 : 1;
    activity.dataset.portalProgress = p.toFixed(4);
    // The overlap spacer must not intercept Hero links while the clipped destination is inert.
    track.style.pointerEvents = enabled && p < 0.9 ? "none" : "auto";
    if (!enabled || p === 1) {
      if (lastProgress !== p) clear();
      activity.inert = reserved && !enabled;
      lastProgress = p;
      return;
    }
    stage?.classList.toggle("portal-hall-hold", scrollY >= start);
    if (p === lastProgress && p === 0) return;
    lastProgress = p;
    const frame = portalFrame(p, width, height);
    activity.classList.add("portal-revealing");
    activity.style.translate = `0 ${scrollY - end}px`;
    activity.style.clipPath = frame.visible
      ? `inset(${frame.y}px ${width - frame.x - frame.width}px ${Math.max(0, sectionHeight - frame.y - frame.height)}px ${frame.x}px round ${frame.radius}px)`
      : "inset(50% 50% 50% 50%)";
    activity.style.pointerEvents = p >= 0.9 ? "auto" : "none";
    activity.inert = p < 0.9;
    for (const key of ["label", "title", "copy", "image", "details"] as const) {
      activity.style.setProperty(`--portal-${key}`, String(frame[key]));
    }
  }

  function focusActivity() {
    activity.querySelector<HTMLElement>("#activity-title, h2")?.focus({ preventScroll: true });
  }

  function arrive() {
    if (location.hash !== "#community") return;
    if (enabled) {
      window.scrollTo({ top: end, behavior: "auto" });
      render(end);
    }
    focusActivity();
  }

  function onFocus() {
    if (enabled && window.scrollY < end - 1) {
      window.scrollTo({ top: end, behavior: "auto" });
      render(end);
    }
  }

  function onClick(event: MouseEvent) {
    const link = (event.target as Element | null)?.closest<HTMLAnchorElement>(
      'a[href="#community"]',
    );
    if (
      !enabled ||
      !link ||
      event.defaultPrevented ||
      event.button !== 0 ||
      event.metaKey ||
      event.ctrlKey ||
      event.shiftKey ||
      event.altKey
    )
      return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    window.scrollTo({ top: end, behavior: "auto" });
    render(end);
    focusActivity();
  }

  activity.addEventListener("focusin", onFocus, { signal: listeners.signal });
  document.addEventListener("click", onClick, { signal: listeners.signal });
  window.addEventListener(
    "scroll",
    () => {
      if (
        world.dataset.webgl !== "ready" &&
        track.dataset.reserved === "true" &&
        hero.getBoundingClientRect().bottom <= 0
      )
        measure();
    },
    { passive: true, signal: listeners.signal },
  );
  window.addEventListener("hashchange", arrive, { signal: listeners.signal });
  window.addEventListener("popstate", arrive, { signal: listeners.signal });

  return {
    measure,
    render,
    progress,
    arrive,
    sceneProgressAtPortal(value, scrollY) {
      return getPortalSceneProgress(value, enabled, scrollY, start, end);
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      listeners.abort();
      clear();
      delete track.dataset.enabled;
      delete track.dataset.reserved;
      delete hero.dataset.portalEnabled;
      delete activity.dataset.portalProgress;
      track.style.removeProperty("pointer-events");
      track.style.removeProperty("--portal-vh");
      track.style.removeProperty("--portal-travel");
    },
  };
}
