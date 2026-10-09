import { useEffect, useLayoutEffect, useRef } from "react";
import {
  transitionPublicReveal,
  type PublicRevealEvent,
  type PublicRevealState,
} from "@/features/landing/landingMotion";

const usePublicLayoutEffect = typeof window === "undefined" ? useEffect : useLayoutEffect;

export function usePublicReveal() {
  const rootRef = useRef<HTMLElement>(null);

  usePublicLayoutEffect(() => {
    const root = rootRef.current;
    if (!root) return;

    const targets = Array.from(root.querySelectorAll<HTMLElement>('[data-plp-reveal="waiting"]'));
    if (targets.length === 0) return;

    root.dataset.motionReady = "true";
    const reveal = (target: HTMLElement, event: PublicRevealEvent) => {
      const state = (target.dataset.plpRevealState as PublicRevealState | undefined) ?? "waiting";
      target.dataset.plpReveal = transitionPublicReveal(state, event);
    };

    if (
      window.matchMedia("(prefers-reduced-motion: reduce)").matches ||
      !("IntersectionObserver" in window)
    ) {
      targets.forEach((target) => reveal(target, "reduced"));
      return;
    }

    const observer = new IntersectionObserver(
      (entries) => {
        entries.forEach((entry) => {
          if (!entry.isIntersecting) return;
          const target = entry.target as HTMLElement;
          reveal(target, "intersect");
          observer.unobserve(target);
        });
      },
      { rootMargin: "120px 0px -8%", threshold: 0.08 },
    );

    targets.forEach((target) => {
      target.dataset.plpRevealState = "waiting";
      observer.observe(target);
    });

    return () => observer.disconnect();
  }, []);

  return rootRef;
}
