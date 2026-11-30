import { afterEach, describe, expect, it, vi } from "vitest";
import { render } from "@testing-library/react";
import { createElement } from "react";
import * as backend from "../api/backend";
import { CoreFavoriteStar } from "./CoreGameViewParts";

vi.mock("../api/backend", async (importOriginal) => ({
  ...(await importOriginal<typeof import("../api/backend")>()),
  logError: vi.fn(),
}));

const CORE = Symbol.for("core.gameView");
const host = globalThis as unknown as Record<symbol, unknown>;

afterEach(() => {
  delete host[CORE];
});

describe("CoreFavoriteStar", () => {
  it("draws Core's star for the app", () => {
    const seen: unknown[] = [];
    host[CORE] = {
      version: 1,
      FavoriteButton: (props: unknown) => {
        seen.push(props);
        return createElement("button", { className: "core-favorite-btn" }, "star");
      },
    };
    const { container } = render(<CoreFavoriteStar appId={77} romId={5} />);
    expect(container.querySelector(".core-favorite-btn")?.textContent).toBe("star");
    expect(seen[0]).toEqual({ appId: 77 });
  });

  it("puts the star in a holder of its own, as the icon buttons after it have", () => {
    host[CORE] = {
      version: 1,
      FavoriteButton: () => createElement("button", { className: "core-favorite-btn" }, "star"),
    };
    const { container } = render(<CoreFavoriteStar appId={77} romId={5} />);
    const holder = container.querySelector("[data-core-star-holder]");
    expect(holder?.firstElementChild?.className).toBe("core-favorite-btn");
  });

  it("draws nothing without Core", () => {
    const { container } = render(<CoreFavoriteStar appId={77} romId={5} />);
    expect(container).toBeEmptyDOMElement();
  });

  it("hides a star that throws and logs it", () => {
    host[CORE] = {
      version: 1,
      FavoriteButton: () => {
        throw new Error("star broke");
      },
    };
    const spy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { container } = render(<CoreFavoriteStar appId={77} romId={5} />);
    spy.mockRestore();
    expect(container.querySelector("[data-core-star-holder]")).toBeEmptyDOMElement();
    expect(backend.logError).toHaveBeenCalledWith(
      expect.stringContaining("Game page extension core.favorite failed to render and is hidden"),
    );
  });
});
