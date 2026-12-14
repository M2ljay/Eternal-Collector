import { describe, expect, it, vi } from "vitest";
import { showModal } from "@decky/ui";
import { missingBiosDescription, showMissingBiosModal, MISSING_BIOS_TITLE } from "./MissingBiosModal";

describe("missingBiosDescription", () => {
  it("names up to three missing files and offers the download when RomM has the BIOS", () => {
    const text = missingBiosDescription({ canDownload: true, missingFiles: ["a.bin", "b.bin", "c.bin", "d.bin"] });
    expect(text).toContain("(a.bin, b.bin, c.bin)");
    expect(text).toContain("Download it from RomM");
  });

  it("gives the fix path when RomM has no BIOS for the console", () => {
    const text = missingBiosDescription({ canDownload: false, missingFiles: [] });
    expect(text).toContain("RomM doesn't have it");
    expect(text).toContain("Firmware in RomM");
    expect(text).not.toContain("()");
  });
});

describe("showMissingBiosModal", () => {
  type Props = {
    strTitle: string;
    strOKButtonText: string;
    strMiddleButtonText?: string;
    onOK: () => void;
    onMiddleButton?: () => void;
    onCancel: () => void;
  };
  const lastProps = (): Props => {
    const calls = vi.mocked(showModal).mock.calls;
    return (calls[calls.length - 1]?.[0] as { props: Props }).props;
  };

  it("maps Download BIOS, Play anyway and Cancel when RomM has the BIOS", async () => {
    const download = showMissingBiosModal({ canDownload: true, missingFiles: [] });
    expect(lastProps().strTitle).toBe(MISSING_BIOS_TITLE);
    expect(lastProps().strOKButtonText).toBe("Download BIOS");
    lastProps().onOK();
    await expect(download).resolves.toBe("download");

    const play = showMissingBiosModal({ canDownload: true, missingFiles: [] });
    lastProps().onMiddleButton?.();
    await expect(play).resolves.toBe("play");

    const cancel = showMissingBiosModal({ canDownload: true, missingFiles: [] });
    lastProps().onCancel();
    await expect(cancel).resolves.toBe("cancel");
  });

  it("offers only Play anyway and Cancel when there is nothing to download", async () => {
    const play = showMissingBiosModal({ canDownload: false, missingFiles: [] });
    expect(lastProps().strOKButtonText).toBe("Play anyway");
    expect(lastProps().strMiddleButtonText).toBeUndefined();
    lastProps().onOK();
    await expect(play).resolves.toBe("play");
  });
});
