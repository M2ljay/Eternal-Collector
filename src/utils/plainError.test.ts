import { describe, expect, it } from "vitest";
import { GENERIC_FAILURE, looksRaw, plainErrorText } from "./plainError";

describe("plainErrorText", () => {
  it.each([
    "Error: boom",
    "TypeError: x is not a function",
    "[Errno 2] No such file or directory",
    "Traceback (most recent call last):",
    "<urlopen error [Errno 111] Connection refused>",
    "HTTP Error 500: Internal Server Error",
    "RommNotFoundError",
    "[object Object]",
    "value was undefined",
    "at fetchThing (index.js:12:3)",
    "C:\\Users\\me\\homebrew\\plugins\\x",
    "/home/deck/homebrew/plugins/eternal-collector/main.py",
  ])("replaces raw output %s", (raw) => {
    expect(looksRaw(raw)).toBe(true);
    expect(plainErrorText(raw)).toBe(GENERIC_FAILURE);
    expect(plainErrorText(raw, "Download failed.")).toBe("Download failed.");
  });

  it.each([
    "Library up to date.",
    "Download failed: Super Mario 64 — disk full",
    "Removed. Backup: C:\\Emulators\\backup",
    "Server sent an unsafe platform path — download aborted",
    "",
  ])("keeps a sentence written for people: %s", (text) => {
    expect(plainErrorText(text)).toBe(text);
  });
});
