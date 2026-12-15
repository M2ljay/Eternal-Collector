import { describe, expect, it, vi } from "vitest";
import { eternalKit, isKitText, kitCss, kitFocusRule, kitOffers, kitToast, KIT_SENDER } from "./eternalKit";

function fakeKit(version: number, overrides: Record<string, unknown> = {}) {
  const features = new Set(["row", "toggle", "plate", "section", "hint", "page", "toast"]);
  return {
    version,
    name: "Eternal Kit",
    colors: { crimson: "#E0314A" },
    css: ".kit-row{color:#fff}",
    focusCss: (kind: string) => (kind === "row" ? "background:#4B545D" : ""),
    toast: vi.fn(() => true),
    has: (feature: string) => features.has(feature),
    components: { Row: () => null, Toggle: () => null, Plate: () => null, Section: () => null, Hint: () => null },
    ...overrides,
  };
}

describe("eternalKit", () => {
  it("reads version 1 from __eternalKit", () => {
    const kit = fakeKit(1);
    expect(eternalKit({ __eternalKit: kit })).toBe(kit);
  });

  it("prefers version 2 from __eternalKit2", () => {
    const v1 = fakeKit(1);
    const v2 = fakeKit(2);
    expect(eternalKit({ __eternalKit: v1, __eternalKit2: v2 })).toBe(v2);
  });

  it("is null without Core, for a wrong version, or a kit without has()", () => {
    expect(eternalKit({})).toBeNull();
    expect(eternalKit(undefined)).toBeNull();
    expect(eternalKit({ __eternalKit: fakeKit(3) })).toBeNull();
    expect(eternalKit({ __eternalKit2: fakeKit(1) })).toBeNull();
    expect(eternalKit({ __eternalKit: { ...fakeKit(1), has: undefined } })).toBeNull();
  });

  it("is null when reading the global throws", () => {
    const host = {};
    Object.defineProperty(host, "__eternalKit", {
      get() {
        throw new Error("nope");
      },
    });
    expect(eternalKit(host)).toBeNull();
  });
});

describe("kitOffers", () => {
  it("needs the feature and its component", () => {
    const kit = fakeKit(1, { components: { Row: () => null } });
    expect(kitOffers(kit as never, "row")).toBe(true);
    expect(kitOffers(kit as never, "toggle")).toBe(false);
    expect(kitOffers(null, "row")).toBe(false);
  });

  it("answers false when has() throws", () => {
    const kit = fakeKit(1, {
      has: () => {
        throw new Error("boom");
      },
    });
    expect(kitOffers(kit as never, "row")).toBe(false);
  });
});

describe("kitCss", () => {
  it("passes the kit's stylesheet", () => {
    expect(kitCss(fakeKit(1) as never)).toBe(".kit-row{color:#fff}");
  });

  it.each([":has(.x){}", '[class*="x"]{}', "</style><script>"])("refuses a sheet holding %s", (css) => {
    expect(kitCss(fakeKit(1, { css }) as never)).toBe("");
  });
});

describe("kitFocusRule", () => {
  it("puts the kit's declarations under Core's focus selector", () => {
    expect(kitFocusRule([".a", ".b"], "row", fakeKit(1) as never)).toBe(
      ".a:is(.gpfocus,:focus-visible),.b:is(.gpfocus,:focus-visible){background:#4B545D}",
    );
  });

  it("is empty without the kit, for an empty answer, or declarations that would break out of the rule", () => {
    expect(kitFocusRule([".a"], "row", null)).toBe("");
    expect(kitFocusRule([".a"], "under", fakeKit(1) as never)).toBe("");
    expect(kitFocusRule([".a"], "row", fakeKit(1, { focusCss: () => "x}y{z" }) as never)).toBe("");
  });
});

describe("kitToast", () => {
  it("hands the toast to Core's toaster under The Collector's name", () => {
    const kit = fakeKit(1);
    expect(kitToast("Library up to date.", { durationMs: 8000 }, kit as never)).toBe(true);
    expect(kit.toast).toHaveBeenCalledWith({ body: "Library up to date.", kind: "core", durationMs: 8000 }, KIT_SENDER);
    expect(KIT_SENDER).toBe("The Collector");
  });

  it("answers false without the kit, when the kit refuses, or when it throws", () => {
    expect(kitToast("x", {}, null)).toBe(false);
    expect(kitToast("x", {}, fakeKit(1, { toast: () => false }) as never)).toBe(false);
    const throwing = fakeKit(1, {
      toast: () => {
        throw new Error("boom");
      },
    });
    expect(kitToast("x", {}, throwing as never)).toBe(false);
  });
});

describe("isKitText", () => {
  it("is a string or a finite number", () => {
    expect(isKitText("a")).toBe(true);
    expect(isKitText(3)).toBe(true);
    expect(isKitText(Number.NaN)).toBe(false);
    expect(isKitText(null)).toBe(false);
    expect(isKitText({})).toBe(false);
  });
});
