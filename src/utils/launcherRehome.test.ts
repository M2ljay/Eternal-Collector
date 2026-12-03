import { describe, it, expect, vi, beforeEach } from "vitest";
import * as backend from "../api/backend";
import * as shortcuts from "./steamShortcuts";
import { isUnderLegacyFolder, rehomeLegacyLaunchers } from "./launcherRehome";

vi.mock("../api/backend", () => ({
  getLauncherLocation: vi.fn(),
  getAppIdRomIdMap: vi.fn(),
  logInfo: vi.fn(),
  logError: vi.fn(),
}));
vi.mock("./steamShortcuts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./steamShortcuts")>();
  return { ...actual, getAppDetails: vi.fn() };
});

const OLD = "C:\\Users\\me\\homebrew\\plugins\\romm-dock";
const NEW_EXE = '"C:\\Users\\me\\homebrew\\plugins\\eternal-collector\\bin\\rom-launcher.exe"';
const NEW_START = "C:\\Users\\me\\homebrew\\plugins\\eternal-collector\\bin";

function details(exe: string): SteamAppDetails {
  return { strShortcutExe: exe } as SteamAppDetails;
}

describe("isUnderLegacyFolder", () => {
  it("matches a quoted Windows launcher in the old folder, case-insensitively", () => {
    expect(isUnderLegacyFolder(`"${OLD}\\bin\\rom-launcher.exe"`, [OLD])).toBe(true);
    expect(isUnderLegacyFolder(`"${OLD.toUpperCase()}\\BIN\\rom-launcher.exe"`, [OLD])).toBe(true);
  });

  it("matches a Linux launcher path", () => {
    expect(
      isUnderLegacyFolder("/home/deck/homebrew/plugins/romm-dock/bin/rom-launcher", [
        "/home/deck/homebrew/plugins/romm-dock",
      ]),
    ).toBe(true);
  });

  it("never matches the new folder, a sibling with the same prefix, or an empty folder", () => {
    expect(isUnderLegacyFolder(NEW_EXE, [OLD])).toBe(false);
    expect(isUnderLegacyFolder(`"${OLD}-old\\bin\\rom-launcher.exe"`, [OLD])).toBe(false);
    expect(isUnderLegacyFolder(`"${OLD}\\bin\\rom-launcher.exe"`, [""])).toBe(false);
  });
});

describe("rehomeLegacyLaunchers", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.stubGlobal("SteamClient", { Apps: { SetShortcutExe: vi.fn(), SetShortcutStartDir: vi.fn() } });
    vi.mocked(backend.getLauncherLocation).mockResolvedValue({
      success: true,
      launcher_exe: NEW_EXE,
      start_dir: NEW_START,
      legacy_plugin_dirs: [OLD],
      migration: { status: "done" },
    });
    vi.mocked(backend.getAppIdRomIdMap).mockResolvedValue({ "101": 1, "102": 2, "103": 3, "104": 4 });
    vi.mocked(shortcuts.getAppDetails).mockImplementation((appId: number) =>
      Promise.resolve(
        {
          101: details(`"${OLD}\\bin\\rom-launcher.exe"`),
          102: details(NEW_EXE),
          103: details('"C:\\Games\\Other\\game.exe"'),
          104: null,
        }[appId] ?? null,
      ),
    );
  });

  it("moves only bound launcher shortcuts that still run the old folder's launcher", async () => {
    expect(await rehomeLegacyLaunchers()).toBe(1);
    expect(SteamClient.Apps.SetShortcutExe).toHaveBeenCalledTimes(1);
    expect(SteamClient.Apps.SetShortcutExe).toHaveBeenCalledWith(101, NEW_EXE);
    expect(SteamClient.Apps.SetShortcutStartDir).toHaveBeenCalledWith(101, NEW_START);
  });

  it("does nothing without old folders", async () => {
    vi.mocked(backend.getLauncherLocation).mockResolvedValue({
      success: true,
      launcher_exe: NEW_EXE,
      start_dir: NEW_START,
      legacy_plugin_dirs: [],
      migration: { status: "none" },
    });
    expect(await rehomeLegacyLaunchers()).toBe(0);
    expect(backend.getAppIdRomIdMap).not.toHaveBeenCalled();
    expect(SteamClient.Apps.SetShortcutExe).not.toHaveBeenCalled();
  });

  it("logs a failure and changes nothing", async () => {
    vi.mocked(backend.getAppIdRomIdMap).mockRejectedValue(new Error("backend down"));
    expect(await rehomeLegacyLaunchers()).toBe(0);
    expect(backend.logError).toHaveBeenCalledWith(expect.stringContaining("backend down"));
    expect(SteamClient.Apps.SetShortcutExe).not.toHaveBeenCalled();
  });
});
