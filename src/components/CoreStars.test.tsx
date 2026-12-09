import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { CoreStars, starCanvasSize } from "./CoreStars";
import { CORE_STARS_CLASS } from "../utils/corePageStyles";

describe("starCanvasSize", () => {
  it("backs the canvas in device pixels and scales CSS pixels onto it", () => {
    expect(starCanvasSize(1920, 1080, 2)).toEqual({ width: 3840, height: 2160, scaleX: 2, scaleY: 2 });
    expect(starCanvasSize(1280, 800, 1.5)).toEqual({ width: 1920, height: 1200, scaleX: 1.5, scaleY: 1.5 });
  });

  it("treats a missing or low ratio as 1", () => {
    expect(starCanvasSize(800, 600, Number.NaN)).toEqual({ width: 800, height: 600, scaleX: 1, scaleY: 1 });
    expect(starCanvasSize(800, 600, 0.5)).toEqual({ width: 800, height: 600, scaleX: 1, scaleY: 1 });
  });
});

describe("CoreStars", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("renders one hidden canvas with the page's star class", () => {
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    const { container } = render(<CoreStars />);
    const canvas = container.querySelector("canvas");
    expect(canvas?.className).toBe(CORE_STARS_CLASS);
    expect(canvas?.getAttribute("aria-hidden")).toBe("true");
  });

  it("draws Core's field at devicePixelRatio: device-pixel backing store, CSS-pixel drawing through the scale", () => {
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frame = cb;
      return 1;
    });
    vi.stubGlobal("devicePixelRatio", 2);
    const context = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillStyle: "",
    };
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(960);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(540);
    const { container } = render(<CoreStars />);
    frame?.(16);
    const canvas = container.querySelector("canvas") as HTMLCanvasElement;
    expect(canvas.width).toBe(1920);
    expect(canvas.height).toBe(1080);
    expect(context.setTransform).toHaveBeenCalledWith(2, 0, 0, 2, 0, 0);
    expect(context.clearRect).toHaveBeenCalledWith(0, 0, 960, 540);
    expect(context.arc).toHaveBeenCalled();
  });

  it("draws nothing while hidden (Core's own canvas is in the page)", () => {
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frame = cb;
      return 1;
    });
    const getContext = vi.spyOn(HTMLCanvasElement.prototype, "getContext");
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(0);
    render(<CoreStars />);
    frame?.(16);
    expect(getContext).not.toHaveBeenCalled();
  });

  it("holds still and draws nothing while off screen or hidden (not intersecting), and draws again when back", () => {
    let frame: FrameRequestCallback | undefined;
    vi.spyOn(window, "requestAnimationFrame").mockImplementation((cb) => {
      frame = cb;
      return 1;
    });
    let report: ((entries: { isIntersecting: boolean }[]) => void) | undefined;
    const disconnect = vi.fn();
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(cb: (entries: { isIntersecting: boolean }[]) => void) {
          report = cb;
        }
        observe() {}
        disconnect = disconnect;
      },
    );
    const context = {
      setTransform: vi.fn(),
      clearRect: vi.fn(),
      beginPath: vi.fn(),
      arc: vi.fn(),
      fill: vi.fn(),
      fillStyle: "",
    };
    const getContext = vi
      .spyOn(HTMLCanvasElement.prototype, "getContext")
      .mockReturnValue(context as unknown as CanvasRenderingContext2D);
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(960);
    vi.spyOn(HTMLElement.prototype, "clientHeight", "get").mockReturnValue(540);
    const timers = vi.spyOn(window, "setTimeout");
    const { unmount } = render(<CoreStars />);
    report?.([{ isIntersecting: false }]);
    frame?.(16);
    expect(getContext).not.toHaveBeenCalled();
    expect(timers).toHaveBeenCalledWith(expect.any(Function), 500);
    report?.([{ isIntersecting: true }]);
    frame?.(100);
    expect(getContext).toHaveBeenCalled();
    unmount();
    expect(disconnect).toHaveBeenCalled();
  });

  it("carries data-core-stars so Core's UI Tour counts it as stars", () => {
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(1);
    const { container } = render(<CoreStars className="tc-stars" host="collector-console-page" />);
    const canvas = container.querySelector("canvas");
    expect(canvas?.className).toBe("tc-stars");
    expect(canvas?.getAttribute("data-core-stars")).toBe("collector-console-page");
  });

  it("stops its frame loop when unmounted", () => {
    vi.spyOn(window, "requestAnimationFrame").mockReturnValue(7);
    const cancel = vi.spyOn(window, "cancelAnimationFrame").mockImplementation(() => undefined);
    const { unmount } = render(<CoreStars />);
    unmount();
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it("uses Core's generator, never a tiled or upscaled image", () => {
    const source = readFileSync(resolve(process.cwd(), "src/components/CoreStars.tsx"), "utf8");
    expect(source).toMatch(/import \{ sharedStarfield, STARFIELD_FPS \} from "\.\.\/utils\/coreStarfield";\r?\n/);
    expect(source).toMatch(
      /context\.setTransform\(size\.scaleX, 0, 0, size\.scaleY, 0, 0\);\r?\n\s*field\.draw\(context, width, height\);/,
    );
    expect(source).not.toMatch(/url\(|background-image|repeat/);
  });
});
