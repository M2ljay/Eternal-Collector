import { describe, it, expect, vi, beforeEach } from "vitest";
import { act, fireEvent, render } from "@testing-library/react";
import { ModsTab, installedEntryCount } from "./ModsTab";
import { getGameMods, listModBuiltins, setModBuiltin } from "../api/backend";
import { showModsModal } from "./ModsModal";
import type { GameModsAnswer, ModTarget } from "../types";

vi.mock("../api/backend", () => ({
  getGameMods: vi.fn(),
  listModBuiltins: vi.fn(),
  setModBuiltin: vi.fn(),
  logError: vi.fn(),
}));
vi.mock("./ModsModal", () => ({
  showModsModal: vi.fn(),
  entrySummary: (e: { size: number | null }) => (e.size == null ? "" : `${e.size} B`),
}));

function target(over: Partial<ModTarget>): ModTarget {
  return {
    target_id: "textures",
    label: "Texture packs",
    scope: "game",
    path: "C:\\emu\\Load\\Textures\\SLUS",
    exists: true,
    game_folder: "SLUS",
    notes: [],
    installed: [],
    installed_truncated: false,
    setting: null,
    accepts: "archive_or_folder",
    kind: "files",
    file_name: null,
    ...over,
  };
}

const entry = (name: string) => ({ name, is_dir: true, size: 10, files: 1, modified: 0, partial: false });

function answer(targets: ModTarget[]): GameModsAnswer {
  return { success: true, emulator: null, game_id: null, targets, omitted: [], note: null };
}

async function settle() {
  await act(async () => {
    for (let i = 0; i < 5; i++) await Promise.resolve();
  });
}

beforeEach(() => {
  vi.mocked(getGameMods).mockReset();
  vi.mocked(listModBuiltins).mockReset();
  vi.mocked(setModBuiltin).mockReset();
  vi.mocked(showModsModal).mockReset();
});

describe("ModsTab (AC4)", () => {
  it("leads with the installed count and Browse mods, then one row per installed mod, no paths", async () => {
    vi.mocked(getGameMods).mockResolvedValue(
      answer([
        target({ installed: [entry("HD Pack"), entry("UI Pack")] }),
        target({ target_id: "cheats", kind: "builtinToggle", label: "Cheats" }),
      ]),
    );
    vi.mocked(listModBuiltins).mockResolvedValue({
      success: true,
      target_id: "cheats",
      file: "x",
      editable: true,
      reason: null,
      entries: [],
      setting: null,
    });
    const { container, getByTestId } = render(<ModsTab romId={7} gameName="Okami" />);
    await settle();
    expect(getByTestId("mods-count").textContent).toBe("2 mods installed");
    const head = container.querySelector(".romm-mods-head")!;
    expect(
      head.compareDocumentPosition(Array.from(container.querySelectorAll(".romm-mods-row"))[0]!) &
        Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      Array.from(container.querySelectorAll(".romm-mods-row")).map(
        (r) => r.querySelector(".romm-mods-row-name")!.textContent,
      ),
    ).toEqual(["HD Pack", "UI Pack"]);
    expect(container.textContent).not.toContain("C:\\");
    fireEvent.click(Array.from(container.querySelectorAll("button")).find((b) => b.textContent === "Browse mods")!);
    expect(showModsModal).toHaveBeenCalledWith(7, "Okami");
  });

  it("switches a built-in code with Steam's toggle and re-reads the list", async () => {
    vi.mocked(getGameMods).mockResolvedValue(
      answer([target({ target_id: "cheats", kind: "builtinToggle", label: "Cheats" })]),
    );
    const listed = (enabled: boolean) => ({
      success: true as const,
      target_id: "cheats",
      file: "x",
      editable: true,
      reason: null,
      entries: [
        {
          entry_id: "inf",
          name: "Infinite ink",
          description: "",
          notes: [],
          enabled,
          can_toggle: true,
          origin: "built-in",
        },
      ],
      setting: null,
    });
    vi.mocked(listModBuiltins).mockResolvedValueOnce(listed(false)).mockResolvedValueOnce(listed(true));
    vi.mocked(setModBuiltin).mockResolvedValue({ success: true } as never);
    const { getByTestId } = render(<ModsTab romId={7} gameName="Okami" />);
    await settle();
    expect(getByTestId("mods-count").textContent).toBe("0 mods installed");
    const input = getByTestId("toggle-input") as HTMLInputElement;
    expect(input.checked).toBe(false);
    fireEvent.click(input);
    await settle();
    expect(setModBuiltin).toHaveBeenCalledWith(7, "cheats", "inf", true);
    expect(listModBuiltins).toHaveBeenCalledTimes(2);
    expect((getByTestId("toggle-input") as HTMLInputElement).checked).toBe(true);
  });

  it("says why when the game takes no mods", async () => {
    vi.mocked(getGameMods).mockResolvedValue({
      success: false,
      reason: "unsupported",
      message: "No mods for this one.",
    });
    const { container } = render(<ModsTab romId={7} gameName="Okami" />);
    await settle();
    expect(container.textContent).toContain("No mods for this one.");
    expect(installedEntryCount(null)).toBe(0);
  });
});
