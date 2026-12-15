# Core's plugin kit

Core (Eternal Core 3.5.1 and later) publishes its plugin kit on Big Picture's window: `window.__eternalKit` (version 1)
and, from Core 3.5.5, `window.__eternalKit2` (version 2, every version 1 member with the same meaning plus a message bus).
The kit draws Core's Option B pieces (rows straight on the starfield, the `#4B545D` focus plate with the 3 px crimson bar,
Core's crimson switch) and raises toasts through Core's toaster. Core's own contract is its
`docs/eternal/PLUGIN-KIT.md`; this page is what The Collector takes from it.

## What The Collector draws with it

`src/utils/eternalKit.ts` reads the kit (version 2 when Core publishes it, else version 1, else none) and never throws;
`src/components/KitParts.tsx` holds the parts. Each part takes the props of the `@decky/ui` control it stands in for:

| Part             | Stands in for | Drawn by the kit as                                                                    |
| ---------------- | ------------- | -------------------------------------------------------------------------------------- |
| `KitToggleField` | `ToggleField` | `Toggle`: Core's switch, crimson when on, the plate grey when off (never Steam's blue) |
| `KitButtonItem`  | `ButtonItem`  | `Row`: the button's text as the label (or `label`, with the text as the value)         |
| `KitField`       | `Field`       | `Row`: the label, the line under it, and the Field's text as the value                 |
| `QamRow`         | —             | `Row`, for the Quick Access panel's own rows                                           |
| `KitStyle`       | —             | the kit's stylesheet, once at the top of the Quick Access panel and the Mods tab       |

Every row, toggle and setting in the Quick Access panel and its pages (Settings, Library, Downloads, System,
Achievements, Data Management, the removed-games cleanup) and the ROM page's Mods switches go through these parts.

A part draws the kit's piece only when Core publishes it and the props are plain text, since the kit's components take
strings and numbers only. Otherwise it draws the `@decky/ui` control, so:

- without Core (the Steam Deck, an older Core, a kit that failed to load) the plugin looks as it did before;
- a row whose content is markup (a spinner, a coloured status, a dropdown) keeps its own markup;
- a `ButtonItem` or `Field` whose handler reads the click event keeps Steam's control, because the kit's row hands no
  event over; a `Field` with props the kit's row does not carry (a style, an icon) keeps Steam's Field.

The panel's own rows that stay markup (`romm-qam-row`) take their focus from the kit's `focusCss("row")` when the kit is
there (`qamCss(kit)` in `src/utils/qamStyles.ts`), and from the plugin's copy of the same values otherwise. The panel's
one primary button (Sync Library) is not a kit piece: the kit has no primary, so it keeps Core's primary form
(`romm-qam-primary`).

## Toasts

`showToast` (`src/utils/toast.ts`) hands a plain-text toast to the kit's `toast`, which reads
*Core · The Collector · ...*: `subtext` joins the body and `duration` becomes `durationMs` (the kit holds it between 2
and 12 seconds). A toast the kit cannot carry (a React body, an `onClick` such as the update offer's *Tap to install*)
or one it refuses (more than four in ten seconds) goes to Steam's toaster as before.

## No raw errors

Core's design brief asks for graceful, branded failure. Every string toast passes `plainErrorText`
(`src/utils/plainError.ts`): an exception's text (`Error: ...`, `TypeError`, `[Errno 2]`, a traceback, a stack frame), a
path inside the plugin loader's folders or an address in memory is replaced by a plain sentence. The status lines that
used to print a caught exception (BIOS downloads, the save slot setup, the launcher switch, a sync conflict, the
removed-games cleanup) say what failed in a sentence and log the exception instead. A failed download's toast and the
Downloads list show the backend's reason only when it is a sentence.

## Colour and selectors

The plugin's crimson (`core.crimson` in `src/theme/coreTokens.ts`) is the kit's `colors.crimson`, `#E0314A`. No
stylesheet the plugin injects holds `:has()` or a class-substring selector (`[class*=...]`); the ROM page's plain-button
rule names the plugin's own button classes instead (`OWN_BUTTON_CLASSES` in `src/utils/corePageStyles.ts`). Both rules,
and the absence of Steam's blue, are checked by `src/noRelationalSelectors.test.ts`.

## Not used yet

The version 2 message bus and `whenOpened` are not used: The Collector already shares its state through its own bridges
([Downloads bridge](downloads-bridge.md), the achievements and mods bridges), and nothing it draws loads lazily.
