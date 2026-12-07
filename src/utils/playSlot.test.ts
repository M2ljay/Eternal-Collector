import { describe, it, expect } from "vitest";
import {
  PLAY_SLOT,
  compactProgress,
  downloadLabels,
  estimateTextPx,
  extractingLabels,
  fitSlotLabel,
  installLabel,
  labelRoomPx,
  pausedLabels,
  percent,
} from "./playSlot";

const MB = 1024 * 1024;

describe("the play slot's measures", () => {
  it("is Core 3.4.19's Play slot in Core's colours", () => {
    expect(PLAY_SLOT).toMatchObject({
      widthPx: 126,
      heightPx: 42,
      fill: "#23282E",
      text: "#FFFFFF",
      progress: "#E0314A",
    });
  });

  it("keeps the menu part inside the slot, so Play and the stats never move", () => {
    expect(labelRoomPx(false)).toBe(126 - 2 * PLAY_SLOT.padXPx);
    expect(labelRoomPx(true)).toBe(126 - PLAY_SLOT.menuPx - PLAY_SLOT.dividerPx - 2 * PLAY_SLOT.padXPx);
  });
});

describe("fitSlotLabel", () => {
  it("takes the first that fits, else the last", () => {
    expect(fitSlotLabel([{ text: "x".repeat(40) }, { text: "ok" }], 60).text).toBe("ok");
    expect(fitSlotLabel([{ text: "x".repeat(40) }, { text: "y".repeat(40) }], 60).text).toBe("y".repeat(40));
  });

  it("counts the throbber against the room", () => {
    const text = "Launching…";
    const room = Math.ceil(estimateTextPx(text)) + 1;
    expect(fitSlotLabel([{ text, throbber: true }, { text }], room)).toEqual({ text });
  });
});

describe("what a download says", () => {
  it("the photo's download (79.8 of 993 MB) reads as a percentage beside the menu part", () => {
    const labels = downloadLabels(83_676_364, 1_041_235_968);
    expect(labels.map((l) => l.text)).toEqual(["79 / 993 MB", "8%"]);
    expect(fitSlotLabel(labels, labelRoomPx(true)).text).toBe("8%");
  });

  it("formats whole MB, one decimal GB, the unit on the total only", () => {
    expect(compactProgress(800 * MB, 993 * MB)).toBe("800 / 993 MB");
    expect(compactProgress(1.25 * 1024 * MB, 3.5 * 1024 * MB)).toBe("1.3 / 3.5 GB");
    expect(compactProgress(300, 1000)).toBe("300 / 1000 B");
  });

  it("never reaches 100% before the end, and never below 0", () => {
    expect(percent(0.999)).toBe(99);
    expect(percent(-1)).toBe(0);
    expect(percent(Number.NaN)).toBe(0);
    expect(percent(2)).toBe(100);
  });

  it("every state's shortest label fits beside a menu part, even at its widest numbers", () => {
    const room = labelRoomPx(true);
    const lists = [
      downloadLabels(999 * 1024 * MB, 999 * 1024 * MB),
      pausedLabels(1),
      extractingLabels(1),
      [{ text: "Resume" }],
    ];
    for (const list of lists) {
      const last = list[list.length - 1]!;
      expect(estimateTextPx(last.text), last.text).toBeLessThanOrEqual(room);
    }
  });

  it("every single-part state's shortest label fits the whole slot", () => {
    const room = labelRoomPx(false);
    for (const text of ["Ready!", "Removing…", "999/999", "Removed", "Launching…", "Syncing…", "Conflict"]) {
      expect(estimateTextPx(text), text).toBeLessThanOrEqual(room);
    }
  });
});

describe("installLabel", () => {
  it("Install keeps its glyph", () => {
    expect(installLabel("Download")).toEqual({ text: "Install", glyph: true });
  });

  it("a longer idle label drops the glyph and is shortened to fit Core's 18px label", () => {
    expect(installLabel("Use Existing Files")).toEqual({ text: "Use Files", glyph: false });
    expect(installLabel("Starting...")).toEqual({ text: "Starting…", glyph: false });
  });
});
