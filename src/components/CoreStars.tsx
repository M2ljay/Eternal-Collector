import { useEffect, useRef, type FC } from "react";
import { sharedStarfield, STARFIELD_FPS } from "../utils/coreStarfield";
import { CORE_STARS_CLASS } from "../utils/coreStarsClass";

/** The canvas's backing store in device pixels for a CSS size, and the scale that maps CSS pixels onto it. */
export function starCanvasSize(
  cssWidth: number,
  cssHeight: number,
  ratio: number,
): { width: number; height: number; scaleX: number; scaleY: number } {
  const r = Math.max(1, Number(ratio) || 1);
  const width = Math.max(1, Math.round(Math.max(0, cssWidth) * r));
  const height = Math.max(1, Math.round(Math.max(0, cssHeight) * r));
  return { width, height, scaleX: cssWidth > 0 ? width / cssWidth : r, scaleY: cssHeight > 0 ? height / cssHeight : r };
}

function heldStill(view: Window): boolean {
  try {
    const running =
      Number((globalThis as { SteamUIStore?: { MainRunningAppID?: unknown } }).SteamUIStore?.MainRunningAppID ?? 0) > 0;
    return running || view.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Core's starfield behind screen two when Core's own canvas is not there (the page's stylesheet hides this one on a
 * Core UI host), and behind the console page (`collector/ConsolePage.tsx`, which Core does not host). The canvas
 * carries `data-core-stars`, the mark Core's own CoreStars canvas carries, so Core's UI Tour counts it as stars
 * (coreUiChecks.ts `isStarCanvas`); `className` places it (the ROM page's `CORE_STARS_CLASS` by default). Adapted from Core's `CoreStars.tsx`, which sizes its canvas in CSS pixels: on a TV that is an upscaled
 * image, so here the backing store is in device pixels and the field draws in CSS pixels through the scale, keeping
 * Core's star count and sizes. Like Core's, it draws at most `STARFIELD_FPS` frames a second and holds still while a
 * game runs, while the page is hidden and under reduced motion.
 */
export const CoreStars: FC<{ className?: string; host?: string }> = ({
  className = CORE_STARS_CLASS,
  host = "collector-rom-page",
}) => {
  const canvas = useRef<HTMLCanvasElement | null>(null);
  useEffect(() => {
    const element = canvas.current;
    if (!element) return;
    const view = element.ownerDocument.defaultView ?? window;
    const field = sharedStarfield();
    let frame: number | undefined;
    let last: number | undefined;
    let stopped = false;
    // 0.34.11: off screen (screen two below the hero) or hidden by the page's stylesheet while Core's own canvas is
    // live, the canvas is not intersecting: it then holds still and checks twice a second instead of drawing.
    let onScreen = true;
    const Observer = (view as unknown as { IntersectionObserver?: typeof IntersectionObserver }).IntersectionObserver;
    const observer = Observer
      ? new Observer((entries) => {
          const entry = entries[entries.length - 1];
          if (entry) onScreen = entry.isIntersecting;
        })
      : undefined;
    observer?.observe(element);
    const paint = () => {
      const width = element.clientWidth;
      const height = element.clientHeight;
      if (!(width > 0) || !(height > 0)) return;
      const size = starCanvasSize(width, height, view.devicePixelRatio);
      if (element.width !== size.width) element.width = size.width;
      if (element.height !== size.height) element.height = size.height;
      const context = element.getContext("2d");
      if (!context) return;
      context.setTransform(size.scaleX, 0, 0, size.scaleY, 0, 0);
      field.draw(context, width, height);
    };
    const tick = (time: number) => {
      frame = undefined;
      if (stopped) return;
      if (element.ownerDocument.visibilityState === "hidden") {
        frame = view.requestAnimationFrame(tick);
        return;
      }
      const still = heldStill(view) || !onScreen;
      if (last === undefined || time - last >= 1000 / STARFIELD_FPS - 1) {
        last = time;
        if (!still) field.advanceTo(time);
        if (onScreen) paint();
      }
      if (still) {
        const timer = view.setTimeout(() => {
          if (!stopped) frame = view.requestAnimationFrame(tick);
        }, 500);
        frame = -timer;
      } else {
        frame = view.requestAnimationFrame(tick);
      }
    };
    frame = view.requestAnimationFrame(tick);
    return () => {
      stopped = true;
      observer?.disconnect();
      if (frame === undefined) return;
      if (frame < 0) view.clearTimeout(-frame);
      else view.cancelAnimationFrame(frame);
    };
  }, []);
  return <canvas ref={canvas} className={className} data-core-stars={host} aria-hidden="true" />;
};
