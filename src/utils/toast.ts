import { toaster } from "@decky/api";
import type { ToastData, ToastNotification } from "@decky/api";
import type { ReactNode } from "react";
import { kitToast } from "./eternalKit";
import { plainErrorText } from "./plainError";

// Decky Loader's key for this plugin: must equal `plugin.json`'s `name`, which
// `utilities/install_plugin` looks the installed folder up by and the plugin list
// shows (decky-loader v3.3.1 browser.py `find_plugin_folder`, plugin-loader.tsx
// overwrites `definePlugin`'s `name` with it). Changing it is a rename in Decky,
// not a label change: docs/architecture/plugin-self-update.md#plugin-name. It was
// "RomM-Dock" until 0.34.0, when the folder became eternal-collector.
export const PLUGIN_NAME = "The Collector";

/** The name the plugin shows for itself: the QAM header (`titleView`) and every toast. */
export const PLUGIN_DISPLAY_NAME = "The Collector";

/**
 * Raise a toast under the plugin's display name.
 *
 * With Core's plugin kit published (`utils/eternalKit.ts`), a plain-text toast goes through Core's toaster and reads
 * *Core · The Collector · ...*; `subtext` joins the body and `duration` becomes the kit's `durationMs` (the kit holds
 * it between 2 and 12 seconds). A toast the kit cannot carry (a React body, an `onClick`), or one the kit refuses (its
 * rate limit), goes to Steam's toaster as before, and so does every toast without the kit.
 *
 * *options* passes through to `toaster.toast` and may override the title, which
 * no call site currently needs: every notice comes from the same plugin, so a
 * second sender would only make the user work out that they are the same thing.
 *
 * Every string body passes `plainErrorText` first, so a raw exception or a file path never reaches the screen.
 */
export function showToast(body: ReactNode, options?: Partial<Omit<ToastData, "body">>): ToastNotification | undefined {
  const shown = typeof body === "string" ? plainErrorText(body) : body;
  if (typeof shown === "string" && kitCarries(options)) {
    const subtext = typeof options?.subtext === "string" && options.subtext ? plainErrorText(options.subtext) : "";
    const title =
      typeof options?.title === "string" && options.title !== PLUGIN_DISPLAY_NAME ? options.title : undefined;
    const sent = kitToast(subtext ? `${shown} ${subtext}` : shown, {
      ...(title !== undefined ? { title } : {}),
      ...(typeof options?.duration === "number" ? { durationMs: options.duration } : {}),
    });
    if (sent) return undefined;
  }
  return toaster.toast({ title: PLUGIN_DISPLAY_NAME, body: shown, ...options });
}

function kitCarries(options: Partial<Omit<ToastData, "body">> | undefined): boolean {
  if (!options) return true;
  const carried = new Set(["title", "subtext", "duration"]);
  return Object.entries(options).every(
    ([key, value]) =>
      value === undefined || (carried.has(key) && (typeof value === "string" || typeof value === "number")),
  );
}
