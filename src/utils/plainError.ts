/**
 * No raw errors on screen (Core's design brief: graceful, branded failure). A backend answer's `message` is written
 * for people and is shown as it is; what is not — an exception's text (`Error: ...`, `TypeError`, `[Errno 2]`, a
 * traceback), a path inside the plugin loader's folders, an address in memory — is replaced by a plain sentence. The raw text belongs in the log.
 */

export const GENERIC_FAILURE = "Something went wrong. Try again.";

const RAW = [
  /\bTraceback\b/,
  /\[Errno\s*-?\d+\]/i,
  /\b[A-Z][A-Za-z]*(?:Error|Exception)\b/,
  /(?:^|[\s:(])Error:/,
  /\bat [\w.$<>]+ \([^)]*:\d+:\d+\)/,
  /\b0x[0-9a-f]{6,}\b/i,
  /\[object \w+\]/,
  /\bundefined\b|\bNaN\b/,
  /<urlopen error|HTTP Error \d{3}/i,
  /(?:^|[\\/])(?:homebrew|py_modules)[\\/]/i,
];

/** Whether *text* reads as raw error output rather than a sentence written for people. */
export function looksRaw(text: string): boolean {
  return RAW.some((pattern) => pattern.test(text));
}

/** *text* when it is a plain sentence; *fallback* when it reads as raw error output. */
export function plainErrorText(text: string, fallback: string = GENERIC_FAILURE): string {
  return looksRaw(text) ? fallback : text;
}
