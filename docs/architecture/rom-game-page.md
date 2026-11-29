# ROM Game Page (Core design)

A ROM's Steam game page is Steam's own app-details page with The Collector's panel in place of Steam's overview panel.
User-facing behaviour is in [Managing Games](../user-guide/managing-games.md#the-game-detail-panel); this page is how
the page is put together and which rules it keeps.

## Layout

The Core page follows the Clean Gameview theme (v1.8 Lz, SuchMeme and Leozito, MIT) the way Core's restyle of Steam's
own game page will, so a ROM page and a Steam page look the same. It has two screens.

**Screen one** is a place to see the art: Steam's hero art fills the view (`object-fit: cover`, 60% brightness, Steam's
top gradient cleared), Steam's logo is locked bottom-left at most 120px tall (Steam draws the name as text when there is
no logo), and a transparent play bar sits along the bottom above the footer. Measures (`GAME_VIEW` in
`utils/corePageStyles.ts`): an 80px play bar over a 40px footer, so Steam's `TopCapsule` is `100vh - 120px` tall and the
play bar row is 120px with 40px of bottom padding. Nothing else is drawn over the art.

**Screen two**, one D-pad press down from the play bar, is the Core page: black with the stars, the tab row and the
active tab's content. No chips: Core's Steam pages carry none, so the platform chip is gone too (Core 3.3.12 hid it
meanwhile). The page moves a
whole screen at a time, never part-way (`utils/scrollHelpers.ts`): focus entering screen two from the play bar puts it
at the top of the view (`scrollToScreenTwo`), focus coming back up into the play bar puts the page back at screen one
(`snapToScreenOne`, a `focusin` listener on the play bar), and Y (`onOptionsButton`) does the same and focuses the play
button (`scrollToScreenOne`). Each jump is instant and made once more on the next animation frame, because Steam scrolls
a newly focused element into view itself (animated, to the nearest edge), which is what left the page half-scrolled.

### The play bar

Core 3.3.13's play bar for Steam games, drawn the same way. Steam's own play-section classes (`PlaySection`,
`ActionRow`, `ActionButtonAndStatusPanel`, `AppButtons`, `appActionButtonClasses.PlayButtonContainer`) are kept, so a
Core rule for Steam's play bar reaches both pages. Left to right:

- Play, compact and crimson: sized to its icon and label between `playMinWidth` and `playMaxWidth` (140px and 170px by
  default), square, no ring or shadow; focus is a lift (`translateY(-2px)`). Or the Download / progress / conflict
  states, then the disc, exe and version pickers when the game has them.
- One quiet line in hint grey (`.romm-stat-line`), no labels, boxes or dividers, joined by `statSeparator` (` · `): the
  space required (not installed), play time, last played, achievements (`earned/total`, when RomM knows the game), the
  emulator or core, and the legacy-slot and missing-BIOS warnings. Core's order for Steam's line is play time, last
  played, achievements; the emulator has no Steam counterpart, so it follows them.
- The icon group (`.romm-core-icons`), at the far end when `iconsAtEnd`: plain 48px glyphs on no background, gunmetal
  fill and the lift on focus, no outline. Emulator or core (only with more than one), Mods (when Forge has not
  registered its tab), save sync (a cloud marked synced, waiting, conflict or off; opens Your stuff, or Activity's Save
  sync card while save sync is off), controller layout (`SteamClient.Apps.ShowControllerConfigurator`), Options, then
  Core's Favorite star when Core is loaded (as Core appends it to Steam's row). The Start button opens Options from
  anywhere on the play bar.

The measures come from Core (`playBar` in `core.gameView`, below) when it publishes them, and from the same defaults
otherwise (`DEFAULT_PLAY_BAR` in `utils/coreGameView.ts`). Each value is checked before it goes into the stylesheet: a
CSS value outside a short plain pattern, or a separator longer than five characters, keeps its default. The Steam Deck
keeps its older row (cells, label over value).

## Tabs

Screen two reads like a Steam game page's: Activity, Your stuff, Community, Game Info, then the tabs other plugins
register (Forge's Mods), in that order and with Steam's English words (Steam draws "Your stuff" with a small s; the TV
snapshot of 3.3.12 shows it). The four are there for every ROM, so a setting or a version switch never removes the tab
the user is on; a pane inside it comes and goes instead. Nothing was dropped in the move from the earlier six tabs:

| Tab        | Holds (in order)                                                                                                                                                                                | Earlier tab            |
| ---------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| Activity   | The cards (RetroAchievements 10, Save sync 30, registered cards: Forge's Mods 20, Core's How long to beat 50, a Club card 40), the description, the RetroAchievements list with goals and notes | Overview, Achievements |
| Your stuff | Save slots, sync status and conflicts (setup wizard first), Updates & DLC (installed), the cover and the artwork picker                                                                         | Saves, Overview, Media |
| Community  | A line saying RetroAchievements leaderboards and the Club are not on ROM pages yet                                                                                                              | (none)                 |
| Game Info  | Details rows (with an Emulator row when the core needs no BIOS), the ROM file, BIOS files and the active core, Core's How long to beat                                                          | Details, BIOS          |
| Mods       | Forge's tab (`ext:forge.mods`), and any other extension tab after it, by `order`                                                                                                                | Mods (Forge)           |

Earlier pane names still open the right tab: `romm_tab_switch` and the cards pass names such as `saves`, `bios` or
`achievements`, and `romTabFor` maps them (`saves`/`media` to Your stuff, `details`/`bios` to Game Info,
`info`/`achievements` to Activity). This is the plan Core publishes as `romPlan` / `romTabs` (CORE-UI.md, "3.3.12: the
game view, second pass").

The RetroAchievements list now loads when Activity first shows (it opens on Activity), not on a separate tab press: one
`get_achievements` + `get_achievement_progress` pair per page mount, answered from the backend's cache when warm. The
saves still load only when Your stuff is first shown (`useSaveSlotsLoad`).

## Core's parts

Eternal Core (3.3.12 and later) publishes `window[Symbol.for("core.gameView")]`: `{ version, tabs, romTabs, romPlan,
HowLongToBeat, FavoriteButton, lookup }`, and from 3.3.13 `playBar`. `utils/coreGameView.ts` reads it on every render
and answers `null` (no Core, another shape, a throw); `components/CoreGameViewParts.tsx` draws:

- **Favorite star** (`FavoriteButton`, props `{ appId }`) last in the play bar's icon group. It toggles Steam's
  Favorites collection for the shortcut, which Core reads from Steam; The Collector holds no state for it.
- **How long to beat** (`HowLongToBeat`, props `{ appId, name, rom: true, placement: "info" }`) at the end of Game Info.
  Core registers the same card on Activity itself, as an Overview card (`core.hltb`, order 50) through the game page
  registry. The card draws nothing while it looks up and when HowLongToBeat has no data.

Both are another plugin's components and render inside `ExtensionBoundary`, keyed by part and ROM (`core.favorite`,
`core.hltb.info`): a throw hides that part and is logged. Without Core neither is drawn.

RomM's own HowLongToBeat times are not passed to Core's card: RomM stores them only with `HLTB_API_ENABLED` on the
server, The Collector's metadata cache does not carry them (it would need a schema change), and Core's card takes no
times from outside (it looks them up and caches them itself).

The save-sync warnings (RetroArch writing saves beside the ROM, sync blocked) render after the play bar on Windows, at
the top of screen two.

## Structure

`patches/gameDetailPatch.tsx` finds Steam's `InnerContainer` and replaces the native `AppDetailsOverviewPanel` with
`rommPageWrapper`: a `div` carrying the native panel's class (so it takes part in Steam's flex layout and scrolling)
that holds `RomMPlaySection` and `RomMGameInfoPanel`. Steam keeps drawing the header (hero art and logo) above it.

| Part           | Module                                                  | Owns                                                                             |
| -------------- | ------------------------------------------------------- | -------------------------------------------------------------------------------- |
| Play bar       | `components/RomMPlaySection.tsx`, `CustomPlayButton`    | Play/Download states, pickers, the stat line, the icon group                     |
| Tabs           | `components/PanelTabBar.tsx`, `utils/coreGameView.ts`   | Activity, Your stuff, Community, Game Info, then extension tabs                  |
| Overview cards | `components/RomOverviewCards.tsx`, `GamePageExtensions` | RetroAchievements (order 10) and Save sync (30) among registered cards, by order |
| Panes          | `components/panelTabContent.tsx`                        | Description, details (`GameInfoTab`), media (`RomMediaTab`), saves               |
| Core's parts   | `components/CoreGameViewParts.tsx`                      | Core's Favorite star and How long to beat card, the Community line               |
| Core styles    | `utils/corePageStyles.ts`                               | The one stylesheet for the Core page                                             |
| Family tones   | `theme/coreTokens.ts` (`consoleFamily`, `familyTones`)  | RomM platform slug to PlayStation / Nintendo / Sega / Xbox / retro               |

The two-screen layout, the stat line and the play bar's icon group render only under the Windows look (`nativeLook()`),
where the wrapper is the game view (`.romm-game-view`) and the info panel's screen-two root is the Core page
(`.romm-core-page`). The tabs, cards and panes are the same on every platform; the Steam Deck keeps its older play row.

## The Core page's styles

`ensureCorePageStyles()` injects one stylesheet into Big Picture's document the first time a ROM page renders. Every
rule is scoped under `.romm-game-view`; the ones that reach Steam's header go through
`InnerContainer:has(> .romm-game-view)`, so a Steam game page is never touched:

- `InnerContainer` is black; `TopCapsule` is screen one's height; `HeaderBackgroundImage` is `100vh`, so the art runs
  under the transparent play bar; `ImgSrc` is cover and dimmed; `TopGradient` is cleared; `BoxSizer` (the logo) is
  locked bottom-left.
- The game view is transparent for its first 120px (the play bar) and black below; the Core page (screen two) has a
  black `background-color` of its own.
- The tab row is 58px tall with the tabs centred, as Steam's is on the TV; tabs carry one crimson underline (an inset
  shadow, so it never shifts the row); a focused tab is gunmetal.
- Cards are gunmetal with `var(--core-radius-float, 10px)`; focus is gunmetal raised plus a crimson outline, no glow.

A class map Steam renames leaves its rule out; the rest still applies.

### Stars

Core UI's design rule is that a black surface gets the Core Starfield. Core UI (3.3.7 and later) lists `.romm-core-page`
as a host from another plugin ("collector-rom-page", CORE-UI.md "Hosts from other plugins"): while Core UI is on, it
sets `data-core-ui-host="1"` on the element and puts its animated canvas first inside it, covering the part on screen.
Two things on this side keep that contract: the Core page is screen two only, so it holds no art and the stars never
reach the hero; and it keeps a painted, non-transparent `background-color`, which is how Core tells the plugin still
draws the page (a transparent page is treated as left behind). While Core UI is on but has not attached (an older Core),
a still, seeded field (`.romm-core-stars`, `starfieldSvg`, no star above 24% opacity) shows instead; without Core UI the
page is plain black.

## Rules kept

- **ROM identity.** The play bar renders from the play section's `useGameDetail` state; the Overview cards render from
  the panel's state (`raId`, `achievements`, `saveSyncEnabled`, `saveStatus`, `conflicts`) and read nothing
  themselves. `achievements` is written only alongside `raId`, at the two identity writes (`loadData` and the version
  switch), so a switch re-renders the cards with the switched-to version's answers. Card and tab presses only set
  `activeTab`; no write crosses an `await`, so the `writerForRom` / `RomBinding` rule has no new site.
- **Every action stays reachable.** The Options menu holds what the separate RomM Actions and Steam Properties buttons
  held; the save sync button reaches the saves in Your stuff; the cover is in Your stuff, the description on Activity,
  BIOS in Game Info.
- **Controller.** The play bar, tab row, card grid and panes are `Focusable` rows and columns; cards are
  `DialogButton`s, so A opens their tab.
