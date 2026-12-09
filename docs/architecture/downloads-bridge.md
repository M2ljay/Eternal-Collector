# Downloads Bridge

`window.__eternalCollectorDownloads` (`src/utils/collectorDownloadsBridge.ts`) lets another plugin — Core's Downloads
page, which shows ROM downloads next to Steam's — read The Collector's download queue and act on it. It is installed and
withdrawn with the plugin like the [achievements bridge](achievement-journal.md#achievements-bridge): published frozen
on load, announced with the `eternal_collector_downloads_ready` event, and removed on dismount only if the global is
still this bridge.

## Contract

Core's pages build against exactly this shape; a change to it is a new `version`.

```ts
interface CollectorDownloadsBridge {
  readonly version: 1;
  list(): Promise<{ ok: true; items: Item[] } | { ok: false; reason: string }>;
  pause(romId: number): Promise<{ ok: true } | { ok: false; reason: string }>;
  resume(romId: number): Promise<{ ok: true } | { ok: false; reason: string }>;
  cancel(romId: number): Promise<{ ok: true } | { ok: false; reason: string }>;
  clearCompleted(): Promise<{ ok: true } | { ok: false; reason: string }>;
  subscribe(cb: (items: Item[]) => void): () => void; // at most 4 calls a second
}
interface Item {
  romId: number;
  appId: number | null; // the Steam shortcut appId
  name: string;
  console: string; // the platform name the plugin shows
  state: "active" | "queued" | "paused" | "done" | "failed";
  bytes: number;
  total: number;
  speedBps: number | null;
  coverUrl: string | null; // a public https cover only
  finishedAt: string | null; // ISO-8601, UTC
}
```

## Where each part comes from

| Part                           | Source                                                                                                                                                                |
| ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `list()`                       | `get_download_queue`, the backend's queue                                                                                                                             |
| `subscribe()`                  | the download store (`src/utils/downloadStore.ts`), which the `download_progress`, `download_complete` and `download_failed` listeners in `src/index.tsx` already feed |
| `pause` / `resume` / `cancel`  | `pause_download`, `resume_download`, `cancel_download`                                                                                                                |
| `clearCompleted()`             | `clear_completed_downloads`, then the store drops its finished entries, as the Quick Access queue does                                                                |
| `appId`, `console`, `coverUrl` | `get_rom_public_card` (`NowPlayingService.public_card`), asked once per ROM and kept                                                                                  |
| `speedBps`                     | measured by the bridge from the bytes of successive frames (a moving average)                                                                                         |
| `finishedAt`                   | stamped by the bridge when it first sees the download finished                                                                                                        |

- **State.** `downloading` and `extracting` are `active`; `completed` is `done`; a `cancelled` entry is not listed
  (cancelling removes it from the queue anyway).
- **Before the card arrives** an item has `appId: null`, `coverUrl: null` and RomM's own platform name; a subscriber
  hears again once the card is read. A ROM without a Steam shortcut keeps `appId: null`.
- **`speedBps`** is `null` unless the download is active and the bridge has seen two frames with different byte counts.
- **`finishedAt`** is `null` for a download that finished before this plugin load (the backend's queue does not keep
  the time).
- **`subscribe`** calls back once at once, then on every queue change, at most once every 250 ms with the newest state.
  Each subscriber gets its own copy of the items; one that throws is ignored.

## Safety rules

The achievements bridge's rules, held the same way:

- **No wrapper throws.** A rejected callable is `bridge_error`; a malformed answer `backend_error`.
- **Fixed failure codes, no message text.** A backend refusal keeps its `reason` only when it is a plain code
  (`target_occupied` from a resume, for one); anything else is `backend_error`. A ROM id that is not a positive
  integer is `bad_request` before any backend call.
- **Nothing points at the RomM server.** `coverUrl` is only a public metadata-provider URL under the
  [now-playing rule](now-playing-presence.md#covers-never-the-romm-server) — `public_cover_url` in the backend, checked
  again in the bridge against the same hosts (a test pins the two lists equal) — never a RomM asset path, the server
  origin, a token or a ScreenScraper URL. No item carries a file path or an error message.
- **Read and act only.** The actions are the ones the Quick Access queue already offers; the bridge adds no callable of
  its own beyond the read-only card.

## Key files

| File                                         | Role                                               |
| -------------------------------------------- | -------------------------------------------------- |
| `src/utils/collectorDownloadsBridge.ts`      | The bridge                                         |
| `src/utils/collectorDownloadsBridge.test.ts` | Its contract tests                                 |
| `src/utils/downloadStore.ts`                 | The queue the events feed                          |
| `py_modules/services/now_playing.py`         | `public_card`: shown platform, appId, public cover |
| `py_modules/domain/now_playing.py`           | `public_cover_url`, the cover rule                 |
