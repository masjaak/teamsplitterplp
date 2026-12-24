import { useEffect, useRef, useState } from "react";
import type { ReactNode } from "react";
import { buildHeroTeamPool } from "./heroTeamAssets";
import { advanceHeroProgress } from "./hall/heroProgress";
import { mountHallPortal, type HallPortalRuntime } from "./hall/hallPortalRuntime";
import {
  shouldStartHallScene,
  transitionHallScene,
  type HallSceneEvent,
  type HallSceneState,
  usesStaticHallPresentation,
} from "./hall/hallSceneState";

type HallScene = {
  update: (progress: number, reduced?: boolean, force?: boolean, draw?: boolean) => void;
  dispose: () => void;
};

type HallRuntimeModule = {
  createClubhouse: (
    host: HTMLDivElement,
    invalidate: () => void,
    currentState: () => { progress: number; reduced: boolean },
    teams: Array<{ id: string; name: string; path: string; valid: boolean }>,
    signal: AbortSignal,
    assets: { variant: string; modelFiles: string[]; modelRequests: Promise<Response>[] },
  ) => Promise<HallScene>;
};

type HeroVisualState = {
  expand: number;
  stageTop: number;
  stageInset: number;
  stageBottom: number;
  radius: number;
  introOpacity: number;
  introY: number;
  cardsX: number;
  cardsY: number;
  cardsRotate: number;
  cardsScale: number;
  ranksX: number;
  ranksY: number;
  ranksRotate: number;
  ranksScale: number;
};

type HeroMotionModule = {
  heroProgress: (y: number, top: number, pinnedTravel: number, viewport: number) => number;
  heroState: (progress: number, height: number, width: number, mobile: boolean) => HeroVisualState;
};

const POSTER = "/assets/plp-hall/posters";

export function HallPortal({
  children,
  navigation,
  heroContent,
}: {
  children: ReactNode;
  navigation: ReactNode;
  heroContent: ReactNode;
}) {
  const heroRef = useRef<HTMLElement>(null);
  const heroCopyRef = useRef<HTMLDivElement>(null);
  const stageBackgroundRef = useRef<HTMLDivElement>(null);
  const stagePropsRef = useRef<HTMLDivElement>(null);
  const cardsRef = useRef<HTMLImageElement>(null);
  const ranksRef = useRef<HTMLImageElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const activityRef = useRef<HTMLDivElement>(null);
  const worldRef = useRef<HTMLDivElement>(null);
  const stateRef = useRef<HallSceneState>("poster");
  const sceneRef = useRef<HallScene | undefined>(undefined);
  const heroMotionRef = useRef<HeroMotionModule | undefined>(undefined);
  const [sceneState, setSceneState] = useState<HallSceneState>("poster");
  const posterView =
    sceneState === "fallback" || usesStaticHallPresentation(sceneState, false) ? "static" : "intro";

  useEffect(() => {
    // React StrictMode replays effects in development; each mount owns a fresh scene lifecycle.
    stateRef.current = "poster";
    setSceneState("poster");
    const hero = heroRef.current;
    const heroCopy = heroCopyRef.current;
    const stageBackground = stageBackgroundRef.current;
    const stageProps = stagePropsRef.current;
    const cards = cardsRef.current;
    const ranks = ranksRef.current;
    const track = trackRef.current;
    const activity = activityRef.current;
    const world = worldRef.current;
    if (
      !hero ||
      !heroCopy ||
      !stageBackground ||
      !stageProps ||
      !cards ||
      !ranks ||
      !track ||
      !activity ||
      !world
    )
      return;

    let disposed = false;
    let visible = false;
    let frame = 0;
    let generation = 0;
    let previousTime = performance.now();
    let displayedProgress = 0;
    let activeAbort: AbortController | undefined;
    const events = new AbortController();
    const preference = window.matchMedia("(prefers-reduced-motion: reduce)");
    const portal: HallPortalRuntime = mountHallPortal({
      hero,
      track,
      activity,
      world,
      reduced: () => preference.matches,
    });

    const dispatch = (event: HallSceneEvent) => {
      if (disposed) return null;
      const next = transitionHallScene(stateRef.current, event);
      if (!next) return null;
      stateRef.current = next;
      setSceneState(next);
      return next;
    };

    const schedule = () => {
      if (!disposed && !frame) frame = window.requestAnimationFrame(draw);
    };

    const draw = (time: number) => {
      frame = 0;
      if (disposed) return;
      const scrollY = window.scrollY;
      const ready = world.dataset.webgl === "ready";
      portal.render(scrollY);
      const heroTop = hero.getBoundingClientRect().top + scrollY;
      const pinnedTravel = Math.max(0, hero.offsetHeight - window.innerHeight);
      const heroProgress =
        heroMotionRef.current?.heroProgress(scrollY, heroTop, pinnedTravel, window.innerHeight) ??
        0;
      const target = portal.sceneProgressAtPortal(heroProgress, scrollY);
      displayedProgress = advanceHeroProgress(
        displayedProgress,
        target,
        time - previousTime,
        ready,
        preference.matches,
      );
      previousTime = time;
      const staticPresentation = usesStaticHallPresentation(stateRef.current, preference.matches);
      const visualProgress = staticPresentation ? 0.75 : displayedProgress;
      const heroFrame = heroMotionRef.current?.heroState(
        visualProgress,
        window.innerHeight,
        window.innerWidth,
        window.innerWidth <= 760,
      );
      if (heroFrame) {
        const frameClip = `inset(${heroFrame.stageTop}px ${heroFrame.stageInset}px ${heroFrame.stageBottom}px round ${heroFrame.radius}px)`;
        stageBackground.style.clipPath = frameClip;
        stageProps.style.clipPath = frameClip;
        const sceneTop = Math.max(
          0,
          heroFrame.stageTop - window.innerHeight * 0.2 * (1 - heroFrame.expand),
        );
        world.style.clipPath =
          heroFrame.expand === 1
            ? "none"
            : `inset(${sceneTop}px ${heroFrame.stageInset}px ${heroFrame.stageBottom}px round ${heroFrame.radius}px)`;
        cards.style.transform = staticPresentation
          ? `translate(${-window.innerWidth * 0.012}px,${window.innerHeight * 0.07}px)`
          : `translate(${heroFrame.cardsX}px,${heroFrame.cardsY}px) rotate(${heroFrame.cardsRotate}deg) scale(${heroFrame.cardsScale})`;
        ranks.style.transform = staticPresentation
          ? `translate(${window.innerWidth * 0.005}px,${window.innerHeight * 0.01}px)`
          : `translate(${heroFrame.ranksX}px,${heroFrame.ranksY}px) rotate(${heroFrame.ranksRotate}deg) scale(${heroFrame.ranksScale})`;
        heroCopy.style.opacity = staticPresentation ? "1" : String(heroFrame.introOpacity);
        heroCopy.style.transform = staticPresentation
          ? "none"
          : `translateY(${heroFrame.introY}px)`;
        heroCopy.inert = !staticPresentation && heroFrame.introOpacity < 0.1;
      }
      sceneRef.current?.update(visualProgress, staticPresentation, false, true);

      if (stateRef.current === "loading" && ready) {
        dispatch("ready");
        portal.measure();
        portal.arrive();
      } else if (stateRef.current === "fallback" && ready) {
        dispatch("context-restored");
        dispatch("ready");
        portal.measure();
        portal.arrive();
      } else if (stateRef.current === "loading" && world.dataset.webgl === "fallback") {
        dispatch("fail");
        portal.measure();
      }
      if (Math.abs(target - displayedProgress) >= 0.0001) schedule();
    };

    const startScene = async () => {
      if (disposed || !shouldStartHallScene(stateRef.current, preference.matches)) return;
      if (!dispatch("load")) return;
      const attempt = ++generation;
      const abort = new AbortController();
      activeAbort = abort;
      delete world.dataset.fallbackReason;
      world.dataset.scenePhase = "modules";
      try {
        const assetsUrl = new URL(
          "/assets/plp-hall/runtime/hero-assets.mjs?v=motion-17-r2",
          window.location.origin,
        ).href;
        const assetsReady = import(/* @vite-ignore */ assetsUrl).then((module) =>
          module.createHeroAssets(abort.signal),
        );
        // A warm service worker must not mix the old runtime with this prefetch contract.
        const runtimeUrl = new URL(
          "/assets/plp-hall/runtime/hero-3d.mjs?v=motion-17-r2",
          window.location.origin,
        ).href;
        const motionUrl = new URL(
          "/assets/plp-hall/runtime/scene-state.mjs",
          window.location.origin,
        ).href;
        const [runtimeModule, motionModule, assets] = await Promise.all([
          import(/* @vite-ignore */ runtimeUrl),
          import(/* @vite-ignore */ motionUrl),
          assetsReady,
        ]);
        if (disposed || attempt !== generation || preference.matches) {
          abort.abort();
          return;
        }
        const runtime = runtimeModule as HallRuntimeModule;
        heroMotionRef.current = motionModule as HeroMotionModule;
        const teams = buildHeroTeamPool().map((team) => ({
          id: team.name
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-|-$/g, ""),
          name: team.name,
          path: team.image,
          valid: true,
        }));
        const scene = await runtime.createClubhouse(
          world,
          schedule,
          () => {
            const staticPresentation = usesStaticHallPresentation(
              stateRef.current,
              preference.matches,
            );
            return {
              progress: staticPresentation ? 0.75 : displayedProgress,
              reduced: staticPresentation,
            };
          },
          teams,
          abort.signal,
          assets,
        );
        if (disposed || attempt !== generation || preference.matches) {
          scene.dispose();
          return;
        }
        sceneRef.current = scene;
        scene.update(displayedProgress, preference.matches, true, true);
        dispatch("ready");
        portal.measure();
        portal.arrive();
        schedule();
      } catch (error) {
        if (disposed || attempt !== generation || preference.matches) return;
        // Do not suppress the actual failure: it makes deployed 3D diagnostics impossible.
        world.dataset.fallbackReason = `${world.dataset.scenePhase ?? "initialization"}: ${error instanceof Error ? error.message.slice(0, 160) : "unknown"}`;
        world.dataset.webgl = "fallback";
        console.warn("[PLP Hall] Static poster fallback", error);
        dispatch("fail");
        portal.measure();
        schedule();
      }
    };

    const observeSceneChange = () => {
      if (world.dataset.webgl === "recovering" && stateRef.current === "ready") {
        dispatch("context-lost");
      }
      if (world.dataset.webgl === "fallback" && stateRef.current === "ready") {
        dispatch("fail");
      }
      portal.measure();
      schedule();
    };

    const onMotionChange = () => {
      if (preference.matches) {
        generation += 1;
        activeAbort?.abort();
        sceneRef.current?.dispose();
        sceneRef.current = undefined;
        world.dataset.webgl = "poster";
        world.dataset.scenePhase = "reduced";
        if (stateRef.current !== "reduced" && stateRef.current !== "disposed") dispatch("reduce");
        portal.measure();
        schedule();
        return;
      }
      if (stateRef.current === "reduced") {
        dispatch(sceneRef.current ? "restore-ready" : "restore");
        if (!sceneRef.current && visible) void startScene();
        portal.measure();
        portal.arrive();
        schedule();
      }
    };

    const maybeStartScene = () => {
      const bounds = hero.getBoundingClientRect();
      visible = bounds.top < window.innerHeight + 160 && bounds.bottom > -160;
      if (visible) void startScene();
    };
    const onScroll = () => {
      maybeStartScene();
      schedule();
    };
    const onResize = () => {
      portal.measure();
      maybeStartScene();
      schedule();
    };
    const resizeObserver =
      typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(onResize);
    resizeObserver?.observe(hero);
    resizeObserver?.observe(activity);
    world.addEventListener("plp-scenechange", observeSceneChange, { signal: events.signal });
    window.addEventListener("scroll", onScroll, { passive: true, signal: events.signal });
    window.addEventListener("resize", onResize, { signal: events.signal });
    preference.addEventListener("change", onMotionChange, { signal: events.signal });

    const observer =
      "IntersectionObserver" in window
        ? new IntersectionObserver(
            (entries) => {
              visible = entries[0]?.isIntersecting ?? false;
              if (visible) void startScene();
            },
            { rootMargin: "160px 0px" },
          )
        : undefined;
    observer?.observe(hero);
    maybeStartScene();
    // Reduced-motion visitors use the approved static Hall composition in normal flow.
    if (preference.matches) dispatch("reduce");
    portal.measure();
    portal.arrive();
    schedule();

    return () => {
      stateRef.current = transitionHallScene(stateRef.current, "dispose") ?? "disposed";
      disposed = true;
      generation += 1;
      activeAbort?.abort();
      events.abort();
      observer?.disconnect();
      resizeObserver?.disconnect();
      window.cancelAnimationFrame(frame);
      sceneRef.current?.dispose();
      sceneRef.current = undefined;
      heroMotionRef.current = undefined;
      portal.dispose();
    };
  }, []);

  return (
    <>
      <noscript>
        <style>{`.portal-track[data-reserved="true"]{margin-top:0;padding-top:0}.portal-track[data-reserved="true"] .plp-hall-portal-content{clip-path:none}`}</style>
      </noscript>
      <section
        id="home"
        ref={heroRef}
        className="plp-hall-portal-hero"
        data-primary-hero="true"
        data-scene-state={sceneState}
        aria-labelledby="hero-title"
      >
        {navigation}
        <div className="hero-sticky">
          <div ref={heroCopyRef} className="plp-hall-hero-copy">
            {heroContent}
          </div>
          <div className="plp-hall-hero-stage">
            <div ref={stageBackgroundRef} className="plp-hall-hero-background" aria-hidden="true" />
            <div ref={stagePropsRef} className="plp-hall-hero-props" aria-hidden="true">
              <img
                ref={cardsRef}
                className="plp-hall-hero-cards"
                src="/assets/plp-hall/hero/cards.webp"
                width={404}
                height={888}
                decoding="async"
                alt=""
              />
              <img
                ref={ranksRef}
                className="plp-hall-hero-ranks"
                src="/assets/plp-hall/hero/ranks.webp"
                width={380}
                height={941}
                decoding="async"
                alt=""
              />
            </div>
            <div
              ref={worldRef}
              className="plp-hall-world clubhouse"
              data-webgl="poster"
              role="img"
              aria-label="Hall of Fame 3D PLP dengan trophy di podium, bendera PLP dan emblem tim resmi."
            >
              <picture className="scene-fallback">
                <source
                  media="(max-width: 340px)"
                  srcSet={`${POSTER}/hall-v063c-320-${posterView}.webp`}
                />
                <source
                  media="(max-width: 375px)"
                  srcSet={`${POSTER}/hall-v063c-360-${posterView}.webp`}
                />
                <source
                  media="(max-width: 760px)"
                  srcSet={`${POSTER}/hall-v063c-390-${posterView}.webp`}
                />
                <source
                  media="(max-width: 900px)"
                  srcSet={`${POSTER}/hall-v063c-768-${posterView}.webp`}
                />
                <source
                  media="(max-width: 1200px)"
                  srcSet={`${POSTER}/hall-v063c-1024-${posterView}.webp`}
                />
                <img
                  src={`${POSTER}/hall-v063c-1440-${posterView}.webp`}
                  width={1440}
                  height={900}
                  alt=""
                  loading="eager"
                  fetchPriority="high"
                  decoding="async"
                />
              </picture>
            </div>
          </div>
          {sceneState === "loading" ? (
            <p className="plp-hall-status" role="status">
              Memuat Hall 3D...
            </p>
          ) : null}
          {sceneState === "fallback" ? (
            <p className="plp-hall-status" role="status">
              Tampilan Hall statis digunakan.
            </p>
          ) : null}
          {sceneState === "reduced" ? (
            <p className="sr-only" role="status">
              Tampilan Hall statis sesuai preferensi gerak.
            </p>
          ) : null}
        </div>
      </section>
      <div ref={trackRef} className="portal-track" data-enabled="false" data-reserved="true">
        <div ref={activityRef} id="hall-destination" className="plp-hall-portal-content">
          {children}
        </div>
      </div>
    </>
  );
}
