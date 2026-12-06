import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import { createStarfield, sharedStarfield, starsForArea, STARFIELD_MAX_COUNT } from "./coreStarfield";

const body = (text: string) => {
  const normalised = text.replace(/\r\n/g, "\n");
  return normalised.slice(normalised.indexOf("// Eternal Core: Core's one starfield"));
};

describe("coreStarfield (verbatim copy of Core's generator)", () => {
  const copy = readFileSync(resolve(process.cwd(), "src/utils/coreStarfield.ts"), "utf8");

  it("says where it comes from, and its body is Core's", () => {
    expect(copy).toMatch(
      /^\/\/ Copied verbatim from Core \(Eternal Core 3\.4\.15, Source\/GamingModeDeckyPlugin\/src\/coreStarfield\.ts\)/,
    );
    expect(body(copy)).toMatch(
      /^\/\/ Eternal Core: Core's one starfield \(docs\/eternal\/CORE-UI\.md, "Black means starfield"; 3\.4\.6 queue item 14d\)\.\r?\n/,
    );
    const core = resolve(process.cwd(), "../m4-identity/Source/GamingModeDeckyPlugin/src/coreStarfield.ts");
    if (existsSync(core)) expect(body(copy)).toBe(body(readFileSync(core, "utf8")));
  });

  it("keeps Core's density and one shared field", () => {
    expect(STARFIELD_MAX_COUNT).toBe(420);
    expect(starsForArea(1920, 1080)).toBe(420);
    expect(sharedStarfield()).toBe(sharedStarfield());
    expect(createStarfield().stars).toHaveLength(STARFIELD_MAX_COUNT);
  });
});
