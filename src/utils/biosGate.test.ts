import { describe, expect, it, vi } from "vitest";
import type { BiosAnswer } from "../api/backend";
import {
  BIOS_DOWNLOADED_TOAST,
  BIOS_DOWNLOAD_FAILED_TOAST,
  MAX_BIOS_DOWNLOAD_ROUNDS,
  biosMissing,
  checkBiosBeforeLaunch,
  type BiosGateDeps,
} from "./biosGate";

const missing = (serverCount = 2): BiosAnswer => ({
  bios_status: {
    needs_bios: true,
    platform_slug: "psx",
    server_count: serverCount,
    local_count: 0,
    all_downloaded: false,
    files: [
      {
        file_name: "scph5501.bin",
        downloaded: false,
        local_path: "",
        required: true,
        description: "",
        classification: "required",
      },
      {
        file_name: "optional.bin",
        downloaded: false,
        local_path: "",
        required: false,
        description: "",
        classification: "optional",
      },
    ],
  },
  bios_level: "missing",
});

const ok: BiosAnswer = {
  bios_status: { needs_bios: true, platform_slug: "psx", server_count: 2, local_count: 2, all_downloaded: true },
  bios_level: "ok",
};

function deps(overrides: Partial<BiosGateDeps> = {}): BiosGateDeps {
  return {
    getBiosStatus: vi.fn(async () => ok),
    downloadRequiredFirmware: vi.fn(async () => ({ success: true, downloaded: 1 })),
    ask: vi.fn(async () => "cancel" as const),
    toast: vi.fn(),
    log: vi.fn(),
    ...overrides,
  };
}

describe("biosMissing", () => {
  it("is true only for a needed BIOS at the missing or partial level", () => {
    expect(biosMissing(missing())).toBe(true);
    expect(biosMissing({ ...missing(), bios_level: "partial" })).toBe(true);
    expect(biosMissing(ok)).toBe(false);
    expect(biosMissing({ ...missing(), bios_level: "unmanaged" })).toBe(false);
  });

  it("never reads an answer without a verdict as missing", () => {
    expect(biosMissing(null)).toBe(false);
    expect(biosMissing({})).toBe(false);
    expect(biosMissing({ ...missing(), bios_status_unknown: true })).toBe(false);
    expect(biosMissing({ ...missing(), bios_status: { ...missing().bios_status!, needs_bios: false } })).toBe(false);
  });
});

describe("checkBiosBeforeLaunch", () => {
  it("goes on without a question when the BIOS is present", async () => {
    const d = deps();
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.ask).not.toHaveBeenCalled();
  });

  it("fails open, logged, when the BIOS answer cannot be read", async () => {
    const d = deps({ getBiosStatus: vi.fn(async () => Promise.reject(new Error("bridge"))) });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("BIOS check before launch failed"));
  });

  it("asks with the missing required files and stops on Cancel", async () => {
    const d = deps({ getBiosStatus: vi.fn(async () => missing()) });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(false);
    expect(d.ask).toHaveBeenCalledWith({ canDownload: true, missingFiles: ["scph5501.bin"] });
  });

  it("goes on when the user chooses Play anyway", async () => {
    const d = deps({ getBiosStatus: vi.fn(async () => missing()), ask: vi.fn(async () => "play" as const) });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.downloadRequiredFirmware).not.toHaveBeenCalled();
  });

  it("offers no download when RomM holds no BIOS for the console", async () => {
    const d = deps({ getBiosStatus: vi.fn(async () => missing(0)), ask: vi.fn(async () => "play" as const) });
    await checkBiosBeforeLaunch(7, d);
    expect(d.ask).toHaveBeenCalledWith(expect.objectContaining({ canDownload: false }));
  });

  it("downloads, checks again and launches once the BIOS is there", async () => {
    const getBiosStatus = vi
      .fn<BiosGateDeps["getBiosStatus"]>()
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(ok);
    const d = deps({ getBiosStatus, ask: vi.fn(async () => "download" as const) });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.downloadRequiredFirmware).toHaveBeenCalledWith("psx");
    expect(d.toast).toHaveBeenCalledWith(BIOS_DOWNLOADED_TOAST);
    expect(getBiosStatus).toHaveBeenCalledTimes(2);
  });

  it("asks again after a download that left the BIOS missing, and stops offering it after the last round", async () => {
    const ask = vi.fn<BiosGateDeps["ask"]>(async (q) => (q.canDownload ? "download" : "cancel"));
    const d = deps({
      getBiosStatus: vi.fn(async () => missing()),
      downloadRequiredFirmware: vi.fn(async () => ({ success: false, message: "" })),
      ask,
    });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(false);
    expect(d.downloadRequiredFirmware).toHaveBeenCalledTimes(MAX_BIOS_DOWNLOAD_ROUNDS);
    expect(ask).toHaveBeenLastCalledWith(expect.objectContaining({ canDownload: false }));
    expect(d.toast).toHaveBeenCalledWith(BIOS_DOWNLOAD_FAILED_TOAST);
  });

  it("toasts a failed download that threw and logs it", async () => {
    const getBiosStatus = vi
      .fn<BiosGateDeps["getBiosStatus"]>()
      .mockResolvedValueOnce(missing())
      .mockResolvedValueOnce(ok);
    const d = deps({
      getBiosStatus,
      ask: vi.fn(async () => "download" as const),
      downloadRequiredFirmware: vi.fn(async () => Promise.reject(new Error("net"))),
    });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.toast).toHaveBeenCalledWith(BIOS_DOWNLOAD_FAILED_TOAST);
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("BIOS download before launch failed"));
  });

  it("launches, logged, when the re-check after a download cannot be read", async () => {
    const getBiosStatus = vi
      .fn<BiosGateDeps["getBiosStatus"]>()
      .mockResolvedValueOnce(missing())
      .mockRejectedValueOnce(new Error("bridge"));
    const d = deps({ getBiosStatus, ask: vi.fn(async () => "download" as const) });
    await expect(checkBiosBeforeLaunch(7, d)).resolves.toBe(true);
    expect(d.log).toHaveBeenCalledWith(expect.stringContaining("BIOS re-check after download failed"));
  });
});
