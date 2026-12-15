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
play bar row is 120px with 40px of bottom padding. The only thing drawn over the art is the darkening behind the play
bar and footer (`HERO_TINT`): a layer of the game view's own (`.romm-game-view::before`), viewport-wide whatever the
column's padding (`left: calc(50% - 50vw)`, `width: 100vw`), from 30vh above the play bar to the screen's bottom edge,
under the play bar (`z-index: 1`) and the logo (`BoxSizer`, `z-index: 2`). Steam's second, blurred copy of the art
(`ImgBlurBackdrop`) is hidden, as Core hides it on Steam's page: it is not dimmed and showed past the hero's edges.

**Screen two**, one D-pad press down from the play bar (landing on the open tab, see [Tabs](#focus-on-the-tab-row)), is
the Core page: black with the stars, the tab row and the active tab's content. No chips: Core's Steam pages carry none,
so the platform chip is gone too (Core 3.3.12 hid it meanwhile).

### Scrolling

Screen two is built as Steam's own: one view tall (`height: calc(100vh + 8px)`, the 8px being the lead below), the tab
row at its top, and the tab content in a scroller of its own (`.romm-tab-content` inside `.romm-core-holder`, a flex
column; no scrollbar, a bottom padding that clears the footer). Steam's page scroller therefore ends exactly at screen
two: its content is screen one's header (`100vh - 120px`), the 120px play bar and screen two, so its last position,
766px on a 758px view, puts the tabs 52px from the top, under the hidden top bar, where Steam's rest (Core UI snapshots
of 2026-11-29, app 2161700: Steam's page rests at 0 or 766 and nowhere else).

Steam's page scroller rests on one of the two screens only (`holdScreens` in `utils/scrollHelpers.ts`, installed by the
info panel on the game view):

- The page rests on the screen holding the focus (`focusedScreen`: the DOM focus, else Steam's `gpfocus`): screen two
  for the Core page, screen one (scroll 0) for the play bar, nothing while the focus is elsewhere (a menu, a modal).
- When the focus is on the other screen than the one the page rests on, the page **slides** there, both ways, over
  `PAGE_SLIDE_MS` (380 ms) on Core's out-curve `cubic-bezier(0.22, 1, 0.36, 1)` — Core's motion tokens (`coreMotion` in
  `theme/coreTokens.ts`, from Core's `coreMotion3425.ts`: the curve of every Core glide and drift, at the length of the
  Library's tab drift). The slide is one instant scroll write per animation frame (`utils/cubicBezier.ts` evaluates the
  curve), started on the first scroll Steam makes for the newly focused element, which it replaces, or on the next
  frame. Its own scroll events are left alone; a scroll of Steam's that lands mid-slide is overwritten by the next
  frame; a focus turning back mid-slide slides back from where the page is; past `GLIDE_DEADLINE_MS` (1.2 s, frames held
  back) the page is put on its screen at once.
- A scroll away from the screen the page rests on while the focus stays there (a capturing `scroll` listener on the
  document sees every ancestor's scroll) is undone at once, in the same frame, so neither Steam's animated
  scroll-into-view (to the nearest edge) nor its header, which comes back on any upward scroll, can leave the page
  part-way.
- With reduced motion (`prefers-reduced-motion: reduce`, Windows' "Show animations" off, the query Core's own pages
  read) the page jumps instead of sliding.
- A focus move inside the tab content keeps the focused element in that scroller's view (`keepInView`: the least scroll,
  16px clear at the top, 56px at the bottom for the footer, the top of an element taller than the view), at once and
  again on the next frame, after Steam's own scroll. It never uses `scrollIntoView`, which would move the page scroller
  as well.
- A tab opens at its top (the content's scroll is reset when the open tab changes).
- Y (`onOptionsButton`, "Scroll to top" in the footer, as Steam's pill reads) focuses the play button
  (`scrollToScreenOne`) and the page slides back to screen one; the play bar's save sync button opens its tab with the
  focus on that tab (`openScreenTwoTab`). Both only move the focus: the hold moves the page.

What the slide copies from Steam's page, and what it cannot: the Core UI snapshots record computed position, display,
overflow, opacity, filter, transform, z-index and colours, not `transition`, `animation` or `scroll-behavior`, and no
Steam script is in them, so Steam's duration and easing are not in the data. Until 0.34.14 the slide used the browser's
smooth scroll (CEF's own curve and length, which depend on the distance); it now runs on Core's motion tokens, so it
has the same length and feel as Core's own motion (Mark V, "ROM page slide speed"). Between Steam's two rests (app
2161700, 2026-11-29 16:52:27 and 16:52:30) the snapshots show only two changes: Steam's top bar fades out and moves up
40px (caught mid-way on 2026-12-02 12:54:18
over a ROM page, at 38% opacity and -25px: it is Steam's own and does the same over both pages), and Steam's screen two
takes a class that lifts it 40px under the top bar. The hero art, the logo and the play bar have the same opacity,
filter and transform at both rests, so no fade, dimming, blur or parallax is applied to ours.

Two layouts came before and failed on the TV. win.39 pinned the tab row (`position: sticky`) in Steam's one page
scroller, so the row covered the element Steam scrolled focus to. win.40 left the row and the content in the page's flow
and jumped once on entering screen two; but every later focus move let Steam scroll the page to the nearest edge, so the
page rested part-way (the snapshots of 2026-12-02: SoulCalibur III at 487, 642 and 704 instead of 766), and scrolling up
brought Steam's top bar back over the play bar.

Screen two is placed and lettered as Steam's own page under Core, measured from the TV (Core UI snapshots of 2026-11-29,
Persona 3 Reload, app 2161700, a 1348 x 758 view) and kept in `DEFAULT_PAGE_STYLE` (`utils/coreGameView.ts`), which
Core's published `pageStyle` overrides value by value:

| Part          | Steam's page (measured)                                                                                |
| ------------- | ------------------------------------------------------------------------------------------------------ |
| Tab row       | 58px tall, its tabs 34px tall 12px below its top, 48px under the play bar at rest; scrolled, the tabs  |
|               | rest 52px from the view's top, under the 40px top bar, the tab content scrolling under the row         |
| Tab lettering | 12px / 700, uppercase, 0.5px letter-spacing, 24px line, steel; 16px side padding                       |
| Open tab      | Colour and a 28 x 3px crimson marker inside the tab, 4px up from its bottom edge: no fill, no weight   |
|               | change (Core 3.4.15: one short line per tab, inside the box, never below it)                           |
| Stats         | Each stat stacked: a 12px / 700 uppercase label (22px line) over a 16px / 500 value (20px line), both  |
|               | hint grey, 24px apart, starting 28px after Play                                                        |
| Icons         | 48px buttons, 26px glyphs, 18px apart (a 10px holder margin and an 8px gap); focus Core's `short` form |
| Play          | Core's: locked to 126 x 42 on both game pages (Core 3.4.19); a 24px glyph box                          |
| Sections      | A Title Case heading, 18px / 500 white, in a 32px box (Core's `parity.heading`), the items             |
|               | straight on the starfield (no panel box); 8px under the tab row, 24px apart. Kickers inside a section  |
|               | (Locked achievements, a card's source) stay 12px / 700 uppercase hint grey (Core 3.4.19 queue, W19)    |

`scrollToScreenTwo` lands screen two 8px past the play bar (the 48px gap less the 40px top bar), so the tab row rests
where Steam's does when scrolled. Behind the page is a dark scrim (`.romm-core-scrim`, `pageStyle.scrim`, default
`rgba(0, 0, 0, 0.72)`) so the pale blurred layer Steam draws behind its pages does not wash out the right half of screen
two; the Starfield draws over it.

### The play bar

Core 3.3.13's play bar for Steam games, drawn the same way. Steam's own play-section classes (`PlaySection`,
`ActionRow`, `ActionButtonAndStatusPanel`, `AppButtons`, `appActionButtonClasses.PlayButtonContainer`) are kept, so a
Core rule for Steam's play bar reaches both pages. Inside the 120px bar the parts sit where Steam's do (`PLAY_ROW`,
Core 3.4.24 P1 #11, measured on tour 3.4.23): the action row 16px under the bar's top, Play centred in its 48px holder,
so Play's top is 26px under the bar's on both pages. The focused Play's white line (`::after`) resets the transform,
clip and animation Steam's own focus shine on that pseudo-element carries, so it cannot be moved off the button.
Left to right:

- Play, compact: its box is Core's. Core 3.4.19 locks `.romm-native-play`, `.romm-btn-play`, `.romm-native-install` and
  `.romm-btn-download-idle` to 126 x 42 on both game pages, so no rule here sets their width, height, padding or
  corners, and Install's container has no size of its own on Windows (the Deck keeps its 200 x 48 group). No ring or
  shadow; its icon and label (Install's too) are centred as one group, 12px apart, not spread to the two ends. Play and
  Install are primary buttons ([Focus](#focus)): at rest the plain button's raised gunmetal with steel text, no crimson;
  focused, Core's crimson with a short white line underneath, never a lift. Only the button changes, never its container
  (`PlayButtonContainer` stays clear, as Core's rule has it). Or one of the other states in the same slot ([The play
  slot](#the-play-slot)), then the disc, exe and version pickers when the game has them, drawn as Core's play bar icon
  buttons (48px tall, transparent, steel, 9px corners, the short line on focus; `.romm-disc-btn` keeps its older
  gunmetal box on the Deck look only). There is no "More" chevron beside Play any more: Steam's bar has none, and its
  one item (Uninstall) is in the Options menu (cog, and the Start button anywhere on the bar).
- The stats (`.romm-stats`), each in Steam's stacked style (`.romm-stat-label` over `.romm-stat-value`), exactly Core
  3.4.19's three, in its order, each with its icon (`.romm-stat-icon`): Last played (calendar), Play time (clock) and
  Achievements `X / Y` (trophy, when the game has RetroAchievements). Nothing else is a stat on Windows: the emulator
  and the BIOS are in [Properties](#properties) with the save slots, an offline server shows on Play ("Play
  (offline)"), and Space required is not shown. The Steam Deck row keeps its Space required, offline, legacy-slot and
  missing-BIOS cells.
- The missing-BIOS warning (`BiosWarning`, `.romm-bios-warning`; Core 3.4.20 queue, X3), after the stats and outside
  them, only when `biosWarningShown` (`utils/playSection.ts`) holds: the core needs a BIOS (`biosNeeded`) and the
  backend's level is `missing` or `partial` (a required file is not on disk). It is hidden for `ok`, `unmanaged` and an
  unknown level, and it reads the game-detail store's BIOS fields only: no request of its own. It reads **BIOS
  missing** (title "This console needs its BIOS") and names no file. A quiet chip in Core 3.4.19's game page colours
  (`BIOS_WARNING` in `utils/corePageStyles.ts`): gunmetal `#23282E`, steel text `#9AA3AE`, a 6px crimson `#E0314A` dot
  as its only accent, 36px tall, 9px corners; focused, the `short` form ([Focus](#focus): the `#4B545D` plate and the
  28 x 3 crimson line inside, no ring). It never moves Play or the stats: it comes after them, and its `flex-shrink`
  (1000) is far above the stats' (1), so a bar short of room shortens the warning (its text ellipsised) before the
  stats. Pressing it sends `romm_tab_switch` `bios` and moves to screen two (`openScreenTwoTab`), and Properties opens
  with the BIOS section focused (below). The Steam Deck row keeps its BIOS cell, shown by the same predicate.
- The icon group (`.romm-core-icons`), at the far end when `iconsAtEnd`, exactly Steam's three: Core's Favorite star
  (`.core-favorite-btn`, when Core is loaded, in the same `MenuButtonContainer` holder as the buttons after it),
  controller layout (`SteamClient.Apps.ShowControllerConfigurator`) and Properties (the cog), both
  `.romm-native-menu-btn`. There is no Mods icon: without Forge, Community's Enhancements row opens The Collector's
  own Mods tab ([Tabs](#tabs)). The save sync cloud and the emulator chip are gone (W19): the saves are in Your stuff and Properties, the
  emulator picker is the cog menu's **Emulator…**. The cog's menu (titled Properties; the
  Start button opens it anywhere on the bar) starts with **Properties…**, which sends `romm_tab_switch` `properties` and
  moves the focus to the Game Info tab (`openScreenTwoTab`), then **Emulator…** (with more than one emulator), then the
  actions. The Steam Deck row keeps its cog and chip.

The stat separator and `iconsAtEnd` come from Core (`playBar` in `core.gameView`, below) when it publishes them, and
from the same defaults otherwise (`DEFAULT_PLAY_BAR` in `utils/coreGameView.ts`), each checked. Play's measures in
`playBar` (and in Core's fuller `playbar`) are not read: Core sizes Play itself. The Steam Deck keeps its older row (cells, label over value).

#### The play slot

Every state of the play button other than Play and Install draws on Windows in Core 3.4.19's Play slot (`PlaySlot`,
`components/PlaySlot.tsx`; measures in `PLAY_SLOT`, `utils/playSlot.ts`; CSS `playSlotCss` in
`utils/corePageStyles.ts`): downloading, paused, extracting, Ready!, uninstalling, Uninstalled, Launching, Syncing
saves, Resolve Conflict and a running game's Resume. One box, 126 x 42 with 4px corners, so Play and the stats never
move: gunmetal `#23282E`, white text, no glow, pulse or flash. Progress (a download, an extraction, a multi-file
uninstall) is Core's crimson `#E0314A` filling from the left behind the text. A state with actions keeps its menu part
inside the 126px: 36px at the right end behind a 1px black divider, a chevron (a resumable download), an X (a download
that cannot pause) or a throbber that cannot be focused (extracting). Focus on either part is the `short` form's look
([Focus](#focus)): the `#4B545D` plate and the 28 x 3 crimson line 4px up, drawn by `::after` above the fill with a 1px
gunmetal keyline so it reads over crimson; no ring or outline.

A running game (Core 3.4.23's decision, queue AC3 / AC4) is Resume and a stop X. Resume fills the whole 126 x 42 slot
and is a primary (`.romm-play-slot-primary`): gunmetal `#23282E` at rest, flat crimson `#E0314A` with the white 28 x 3
line when focused, as Play. The stop X is a button of its own (`.romm-play-stop`), outside the slot: square, 42 x 42 (the
slot's height), 8px to its right (`stopPx`, `stopGapPx` in `PLAY_SLOT`), the two in one row (`.romm-play-group`, which
takes the play container's ref). Gunmetal at rest; focused, the `short` form. It runs Stop Game (the confirmation, then
`stop_running_game` for this ROM); while a stop is in flight it shows a throbber and reads "Stopping...". The row is
50px wider than Play, so the stats sit that much further right while the game runs, as on Steam's page. The Steam Deck
keeps Resume with its Game Actions chevron.

The text always fits: each state offers its labels longest first and the first whose estimated width (`fitSlotLabel`,
Motiva Sans 16px / 600 over-estimated per character) fits the room is drawn: 106px for the whole slot, 69px beside the
menu part. A running download offers "800 / 993 MB" then "81%", so beside its menu part it reads as the percentage;
paused reads "Paused", extracting "45%". Install keeps Core's own button (`.romm-native-install`); a longer idle label
("Use Existing Files", "Starting…") drops the glyph and is shortened to Core's 18px label in 102px ("Use Files").

Why its own parts and not `DialogButton`s: the earlier states were Decky `DialogButton`s with Steam's `PlayButton` class
in a 200 x 48 `PlayButtonContainer`. They carried none of the four Play classes, so neither this page's primary rule nor
Core's `.romm-game-view` Play rule styled them; what did reach them was Core's generic Play lock on Steam's panel
(`ActionButtonAndStatusPanel > :first-child .DialogButton` and `PlayButtonContainer > * > .DialogButton`, rules
"game-actions" and "game-play-parity"), which sized each half to 126 x 42 and cleared every descendant's background, so
the download read as two blue 126px halves (Steam's button colour), the progress fill vanished and the centred text was
clipped on both sides (Core 3.4.20 photo Y19). The slot's parts are Focusables with classes of their own
(`.romm-play-slot`, `.romm-play-slot-main`, `.romm-play-slot-menu`), outside every Core Play selector and Steam's
`PlayButtonContainer` / `AppActionButton`, which Core paints as a primary. The Steam Deck keeps its 200 x 48 group.

## Tabs

Screen two reads like a Steam game page's: Activity, Your stuff, Community, Game Info, then the tabs other plugins
register (Forge's Mods), in that order and with Steam's English words. Without Forge's tab, the Windows page of an
installed game ends with The Collector's own **Mods** tab (`COLLECTOR_MODS_TAB`, below). The four are there for every ROM, so a setting or
a version switch never removes the tab the user is on; a pane inside it comes and goes instead. LB and RB switch tabs
from anywhere on screen two (`tabSwitchHandler` on the `Focusable` that holds the tab row and the content, a held
bumper's repeats ignored, stopping at either end as Steam's tabbed page does; the footer names them). The handler acts
only while that holder is in the document and holds the focus (`holderHasFocus`), never stops or prevents the event, and
moves Steam's gamepad focus to the opened tab, so the focus box never stays on the tab left behind. It does that through
the tab's navigation node: each tab hands Steam a `navRef` holder (`TabNavNodes`, one per tab id, kept by the panel for
its lifetime) and the handler calls the opened tab's `TakeFocus()` (`focusTab`; a DOM `focus()` only when no node was
filled). Core 3.4.15 queue, item 10: a DOM `focus()` alone marks the element without moving Steam's focus, so RB moved
the crimson marker while the grey focus box stayed on the tab left behind. The bar is not `@decky/ui`'s `Tabs`: Core and
Forge wrap that component to add to Steam's own page, and would add to this one too.

The page opens on Activity unless something outside it asked for a tab (`src/utils/romTabRequest.ts`; today only the
achievements bridge's [`openRomAchievements`](achievement-journal.md#achievements-bridge)). The request is keyed by the
shortcut appId and taken once: by the page's first load (`loadData`, which then opens on that tab), or at once by a page
already loaded for that appId. A tab chosen that way is also shown: the panel moves the focus to it and the page to
screen two (`openScreenTwoTab`), because `holdScreens` keeps screen two in view only while it has the focus. A request
nobody takes within 15 seconds is dropped.

### Focus on the tab row

On Steam's tabbed page the focused tab is the open tab, and one Down from Play lands on it. The ROM page keeps the same
rules through the navigation props Steam's focus engine reads, not by moving the focus itself:

- **The page opens with the focus on Play.** As on Steam's page, the play bar's main control (Play, Install / Download,
  or Resolve Conflict) takes Steam's gamepad focus as soon as it shows: `CustomPlayButton` passes Steam's `navRef` and
  calls the node's `TakeFocus()` (`utils/gamepadFocus.ts`; a DOM `focus()` is only the fallback when no node was
  filled). A DOM focus alone marks the control but leaves the page without Steam's focus, so the first Down was spent
  giving the page the focus and only the second moved to the tab row. After 400 ms the control takes the focus again
  only if it went somewhere outside the page meanwhile (another plugin competing for the first focus), never when the
  user already moved within the page.
- **Entering screen two.** The holder (`.romm-core-holder`, `flow-children="column"`) and the tab bar
  (`flow-children="row"`) are both entered on their preferred child (`navEntryPreferPosition` `PREFERRED_CHILD`): the
  holder's is the tab bar (`preferredFocus`), the bar's the open tab. Without it Steam enters a container on its first
  child, or the nearest one, so a Down from the play bar could stop on something other than the open tab first (a
  save-sort warning above the row, the first tab while another is open, an Activity card under the play button), and the
  tab row took a second press. Up from the tab content still enters the row on the open tab.
- **A focused tab opens.** Each tab opens on `onGamepadFocus`, the stick or the D-pad reaching it, as Steam's do; focus
  arriving on the open tab (entering the row, the focus LB / RB move after the tab they open) changes nothing, and the
  panel's `openTab` leaves the state untouched when the tab is already open, so a focus never causes a render loop. Only
  Steam's gamepad focus opens a tab, never a DOM `focus` event. A new page opens on Activity with the focus on Play, as
  Steam's does; if Steam puts the gamepad focus back on a tab when the page is shown again, that tab opens, which keeps
  the marker with the focus box as Steam's page does. So the focus box and the crimson marker are on the same tab after
  any mix of stick and bumper moves.
- **Up from the tab row** returns to the play bar control the focus came down from: `holdScreens` remembers the last
  play bar element to take the focus, and the holder's `onButtonDown` focuses it again on `DIR_UP` from a tab
  (`returnToPlayBar`; nothing remembered, or the control gone, leaves it to Steam). The hold then slides the page back
  to screen one.

Each tab holds what Steam's holds, read from the TV photos of 2026-11-29 (Persona 3 Reload) and Steam's section titles:

| Tab        | Steam's game page                                                                                                                                       | ROM game page                                                                                                                                                                                                                                                                                                                                                                                                  |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Activity   | Post-Game Summary (last session, recording); Activity (friend post box, news, feed)                                                                     | Registered cards (Core's How long to beat always first, a Club card; not Forge's Mods card, and no card of The Collector's own); Post-Game Summary (last played and play time, from Steam's overview of the shortcut); Activity (the achievements count and bar with View all, then the latest unlocks and the cloud saves line as feed rows)                                                                  |
| Your stuff | Achievements ("You've unlocked X/Y (Z%)", the latest unlock as a card, locked badges); Trading Cards; DLC; Media; My Review; Notes                      | Achievements as Steam's (count and full-width crimson bar, the latest unlock as a card with the next unlocks as badges beside it, locked badges, View all for the full rows; goals and notes); Saves (the setup wizard until it is done, then one cloud saves row that opens the save details in Properties); Artwork (the cover and the picker)                                                               |
| Community  | Community Content (screenshots, artwork), Community Guide cards, discussions                                                                            | Core's Walkthrough & Guides pane (`WalkthroughGuides`) when Core publishes it, else the page's own in Core's layout ([Community](#the-community-tab)); then an Enhancements row (Forge's Mods tab, else The Collector's Mods tab). The one place the page offers guides |
| Game Info  | Cover and description, Developer / Publisher / Franchise / Release Date, the feature list on the right, buttons (Store Page, DLC, Guides…), collections | One panel: cover, name, description, the facts (Developer / Publisher, Release Date, Genres, Game Modes, Rating, Region, Languages) and a feature list (platform, players, Achievements, Cloud Saves, Full Controller Support); buttons (Guides, which opens Community, Controller layout, Properties); Core's How long to beat. Properties replaces it with the technical details ([Properties](#properties)) |
| Mods       | Forge's tab                                                                                                                                             | Forge's tab (`ext:forge.mods`), and any other extension tab after it, by `order`; without Forge's, The Collector's own (`mods`, [The Collector's Mods tab](#the-collectors-mods-tab))                                                                                                                                                                                                                          |

### The Collector's Mods tab

`ModsTab` (`components/ModsTab.tsx`; Core 3.4.23 queue AC4) is drawn on the Windows page for an installed game when no
extension with id `forge.mods` is on the page, as the last tab (`mods`; `romTabFor` keeps it as is, and a page that
loses it, Forge registering or the game being uninstalled, falls back to Activity). Its order is Core's Steam Mods tab's:
first a head row over a hairline, the installed-mods count ("2 mods installed", every target's installed entries but a
built-in-toggle target's) and **Browse mods**, which opens the Mods panel (`ModsModal`: installing from Downloads,
removing, the emulator's setting, all behind their confirmations); then Option B rows straight on the starfield, a grey
caps kicker per target (its label) over its rows, a hairline under each row, Core's `row` focus. An installed entry's
row reads its name on the left and its size and date on the right, and opens the Mods panel. A built-in-toggle
target's codes and patches are Steam's ToggleField (Core paints it as its pill), each switch the same `set_mod_builtin`
edit the panel makes, re-read after every change. No path or emulator folder is shown. With Forge on the page, its
Mods tab is the page's and its layout is Forge's (`docs/architecture/game-mods.md`, Forge bridge).

What Steam shows and a ROM cannot have is left out rather than imitated: the friend post box and news (Activity),
trading cards, reviews and recordings (Your stuff), community content and discussions, the Workshop (Community), the
store page, points shop and support buttons (Game Info). Nothing on the page says what is missing: a footnote that names
an absent feature reads as a developer's note. Community owns the guides; Game Info's Guides button opens it, as Steam's
Guides button opens Steam's Community, rather than repeating the guide searches.

Earlier pane names still open the right tab: `romm_tab_switch` and the cards pass names such as `saves`, `bios` or
`achievements`, and `romTabFor` maps them (`saves`/`media`/`content`/`achievements` to Your stuff, `details` to Game
Info, `bios`/`properties` to Game Info's Properties (`opensProperties`), `info`/`overview` to Activity, `guides` to
Community).

### The Community tab

Community holds what Core puts in Steam's Community tab (Core 3.4.23 AC3): Walkthrough & Guides. When Core publishes its
pane (`WalkthroughGuides` in `core.gameView`, Core 3.4.24) the tab draws it with the ROM's app id, name and console
(`rom: true`), inside its own error boundary ([Core's parts](#cores-parts)). Otherwise, or when Core's pane throws, the
page draws its own in the same layout (`RomWalkthroughGuides`, rows from `romGuideRows` in `utils/romGuides.ts`):

- The Walkthrough strip: "Walkthrough", the game's name and "Video · YouTube", with **Start Walkthrough** (the YouTube
  walkthrough search for the game and console, through Core's `openWalkthrough` when published). Once opened the strip
  says "Continue Walkthrough", when it was last opened, and **Resume Walkthrough**. Only the time it was opened is kept,
  in `localStorage` under `romm.walkthrough.opened.<romId>`, as Core keeps it for Steam games.
- Filter pills, as Core's: All, then the filters that have a row (Walkthroughs, Trophies & Bosses). Checklists, which
  Core fills from Steam's community guides, has nothing for a ROM and is not shown.
- Hairline rows, the source on the right: Full walkthrough (Video · YouTube), Walkthroughs, FAQs & maps (GameFAQs),
  Achievement guide (the RetroAchievements game page, for a game it knows) and Boss guide (Video · YouTube). Each opens
  in Steam's browser. Nothing is fetched for them but the RetroAchievements link the backend already answers.

Under either pane, **Enhancements** (source "Mods") is one more row while something can open the game's mods: Forge's
Mods tab, else The Collector's own. Without a name the tab says there are no guides and asks Core for nothing.

### Properties

Steam keeps a game's technical details out of its tabs, in Properties; so does the ROM page (Core 3.4.19 queue, item
W19: no PCSX2, RomM, Forge, `.chd`, `.pnach` or `C:\` on a main tab). Game Info has a second view, `propertiesPane` in
`components/panelTabContent.tsx`, shown while the panel state's `propertiesOpen` is set; the tab bar still marks Game
Info, so LB / RB and the tab row work as on any tab. It holds, with nothing left out of what Game Info and Your stuff
showed before:

- **ROM File** (`romFileSection`): the downloaded file and the no-launch-target note;
- **Emulator**: the active core's label when the core needs no BIOS, else the BIOS pane (`BiosTab`, which names the core
  with its files);
- **Save sync with RomM** (save sync on): the setup wizard or `SavesTab` (slots, files, versions, conflicts, copy to
  slot, new slot, the offline and stranded-version banners), bound to the ROM as Your stuff's saves were;
- **Updates & DLC** (`GameContentSection`, installed games).

It opens from Game Info's **Properties** button, Your stuff's cloud saves row, the cog menu's **Properties…** and the
play bar's BIOS warning (`romm_tab_switch` `properties` / `bios`). **Back to Game Info**, or opening any tab (a press on
Game Info's own tab included), returns to the main view. The button that opens a view is gone once it shows, so the
first button of the new view takes Steam's gamepad focus on mount (`FocusOnMountButton`: Back to Game Info, and
Properties on the way back). A `bios` request opens Properties at its BIOS section instead: each one counts up
`biosFocusRequest` in the panel state, and the BIOS section (`BiosTab`, through `PanelSection`) takes the focus for
each new count, once (Back to Game Info then leaves it alone). Any other way of opening Properties, and leaving it,
resets the count to 0. The save slots load when the saves are first shown, in Your stuff or in Properties
(`useSaveSlotsLoad`).

The RetroAchievements list loads when Activity first shows (Activity draws its digest): one `get_achievements` +
`get_achievement_progress` pair per page mount, answered from the backend's cache when warm, and kept across the switch
to Your stuff. `AchievementsTab` owns that load; on Activity it hands `ActivityFeed` a digest through `renderSummary`
instead of drawing the list. The save slots still load only when the saves are first shown (`useSaveSlotsLoad`).

## Core's parts

Eternal Core (3.3.12 and later) publishes `window[Symbol.for("core.gameView")]`:
`{ version, tabs, romTabs, romPlan,
HowLongToBeat, FavoriteButton, lookup }`, from 3.3.13 `playBar` and
`openWalkthrough`. `pageStyle` (or `style`), screen two's measures and the scrim, is read when Core publishes it: each
number must be finite and between 0 and 1000, each colour `#rrggbb`, the scrim `rgb()`/`rgba()`; anything else keeps the
measured default. From 3.4.19 Core also publishes `parity` (`CORE_GAME_PARITY`, what makes a ROM page look like a Steam
game page); `gameParity` reads its tab row offset (`tabs.topInsetPx`, 40: the tab row's top padding, under the top bar;
Core draws the row's black backing, so the row's own background is not `!important`, and hides its L1 / R1 keys), the
section heading (`heading`: 18px / 500 `#FFFFFF`) and the kicker (`kicker`: 12px / 700 uppercase, 0.5px, `#9AA4AE`),
each checked the same way. Its `plumbing` words (PCSX2, RomM, Forge, `.chd`, `.pnach`, `C:\`) are a rule for the copy,
which Core's UI Tour checks on the main tabs: Activity, Your stuff, Community, Game Info, the Mods tab and the play bar
name none of them (an offline note reads "Offline", the slot setup "Connecting to cloud saves", a removed version "No
longer in your library"); Properties keeps the technical names. `utils/coreGameView.ts` reads it on every render and answers `null` (no Core, another shape, a throw);
`components/CoreGameViewParts.tsx` draws:

- **Favorite star** (`FavoriteButton`, props `{ appId }`) first in the play bar's icon group, in its own
  `MenuButtonContainer` holder so it is spaced as the buttons after it. It toggles Steam's Favorites collection for the
  shortcut, which Core reads from Steam; The Collector holds no state for it.
- **How long to beat** (`HowLongToBeat`, props `{ appId, name, rom: true, placement: "info" }`) at the end of Game Info.
  Core registers the same card on Activity itself, as an Overview card (`core.hltb`, order 50) through the game page
  registry; the card grid puts it first whatever its order, as Core's contract places it. The card draws nothing while
  it looks up and when HowLongToBeat has no data; an extension card that draws nothing is hidden, so it leaves no empty
  tile.
- **Walkthrough & Guides** (`WalkthroughGuides`, Core 3.4.24, props `{ appId, name, platform, rom: true }`) as
  Community's content ([Community](#the-community-tab)), in an `ExtensionBoundary` keyed `core.walkthrough`
  and the ROM, whose fallback is the page's own pane: a throw is logged and the page's pane is drawn instead.
- **Walkthroughs** (`openWalkthrough(title, platform)`) for the own pane's walkthrough search. Without Core,
  `utils/romGuides.ts` opens the same YouTube search itself. Only the game's title and platform name go into a guide
  URL, and only `https://gamefaqs.gamespot.com` and `https://www.youtube.com` are opened (RetroAchievements links go
  through `openRetroAchievementsPage`, which refuses any other host).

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

| Part           | Module                                                 | Owns                                                                     |
| -------------- | ------------------------------------------------------ | ------------------------------------------------------------------------ |
| Play bar       | `components/RomMPlaySection.tsx`, `CustomPlayButton`   | Play/Download states, pickers, the stacked stats, the icon group         |
| Tabs           | `components/PanelTabBar.tsx`, `utils/coreGameView.ts`  | Activity, Your stuff, Community, Game Info, then extension tabs; LB / RB |
| Overview cards | `components/GamePageExtensions.tsx`                    | Registered cards on Activity, by order, Core's How long to beat first    |
| Activity       | `components/ActivityFeed.tsx`, `AchievementsTab`       | Post-Game Summary and the Activity feed                                  |
| Achievements   | `components/AchievementsTab.tsx`                       | Your stuff's Achievements section and the digest for Activity            |
| Cloud saves    | `components/CloudSavesRow.tsx`                         | Your stuff's saves row and the feed's cloud saves line                   |
| Community      | `components/CommunityPane.tsx`, `utils/romGuides.ts`   | Core's Walkthrough & Guides, else the own pane; Enhancements             |
| Panes          | `components/panelTabContent.tsx`                       | Game Info (`GameInfoTab`), Properties, artwork (`RomMediaTab`), saves    |
| Core's parts   | `components/CoreGameViewParts.tsx`                     | Core's Favorite star and How long to beat card                           |
| Core styles    | `utils/corePageStyles.ts`                              | The one stylesheet for the Core page                                     |
| Family tones   | `theme/coreTokens.ts` (`consoleFamily`, `familyTones`) | RomM platform slug to PlayStation / Nintendo / Sega / Xbox / retro       |

The two-screen layout, the stacked stats and the play bar's icon group render only under the Windows look
(`nativeLook()`), where the wrapper is the game view (`.romm-game-view`) and the info panel's screen-two root is the
Core page (`.romm-core-page`). The tabs, cards and panes are the same on every platform; the Steam Deck keeps its older
play row.

## The Core page's styles

`ensureCorePageStyles()` injects one stylesheet into Big Picture's document the first time a ROM page renders, and
`refreshCorePageStylesAtLoad()` replaces its text as soon as the plugin loads (`src/index.tsx`). Steam's document
outlives a plugin update, so before 0.34.12 the previous version's sheet stayed live on every page until the first ROM
page opened: Core's 3.4.25 tour found 0.34.10's relational rules on every capture before that one. The load-time pass
also removes a second copy of the sheet and any of the plugin's other sheets (`PLUGIN_STYLE_IDS`: the ones
`styleInjector.ts` and `nativeLook.tsx` write, which their owners put back when next needed) that an older version left
holding a relational rule. It never throws; without Steam's document or class map it leaves the refresh to the ROM
page. Every
rule is scoped under `.romm-game-view`; the ones that reach Steam's header go through
`InnerContainer.romm-game-view-host`, so a Steam game page is never touched. The host mark is a class the game detail
patch (`markGameViewHost` in `gameDetailPatch.tsx`) adds to the InnerContainer element's own `className` in the render
that puts the game view in, so it is there from the first paint and costs nothing per frame; a Steam game's render
builds a fresh element without it. No rule in this sheet, or anywhere else The Collector injects, uses a relational
`has` selector: Core's 3.4.24 tour measured them costing Steam's Library long tasks, and
`src/noRelationalSelectors.test.ts` fails on one in any shipped source file, comments included. An extension card whose extension drew nothing
(`.romm-ext-card:empty`) is hidden. The rules:

- `InnerContainer` is black; `TopCapsule` is screen one's height; `HeaderBackgroundImage` is `100vh`, so the art runs
  under the transparent play bar; `ImgSrc` is cover and dimmed; `TopGradient` is cleared; `BoxSizer` (the logo) is
  locked bottom-left.
- The game view is transparent for its first 120px (the play bar) and black below; the Core page (screen two) has a
  black `background-color` of its own.
- The tab row and its lettering are Steam's (above); the open tab's marker is the label's pseudo-element, placed against
  the tab itself (the label is `position: static`), 4px up from the tab's bottom edge, inside the box, so it never
  shifts the row; a focused tab is Core's grey plate whose one crimson line is that marker (one line, not two).
- Corners follow Core's "middle ground" (`coreRadii` in `theme/coreTokens.ts`, mirroring Core's `CORE_RADII`): panels
  and cards 8px, buttons, rows and tabs 9px, covers 10px, chips and badges 4px, progress tracks 3px. Only the play bar,
  anchored to the screen's edge, stays square. There are no gunmetal boxes (Core 3.4.15, the owner's decision): cards,
  panels and extension cards (`.romm-panel-section`, `.romm-core-panel`, `.romm-core-card`, `.romm-ext-card`, the
  latest-achievements strip, achievement rows, the saves slot panel) are transparent, so their items sit on the
  starfield under the section headings, and only the focused one takes the grey plate; their focus is described under
  [Focus](#focus). Cards lay their lines out from the top (20px padding, a 22px title line), so two cards side by side
  start their titles at the same height; an extension card in a slot keeps the same 20px. The save details sit in one
  panel (`.romm-saves-panel`) with 16px text (labels 12px; the file rows' label column is 8.5em, so "Last synced:" stays
  on one line), and the slot setup's buttons (`.romm-wizard-btn`) are raised Core buttons. The slot in use carries a
  platinum **ACTIVE** tag with black text: a crimson underline there read as focus. An extension card's text wraps
  rather than being cut off.
- Text comes in three sizes: 12px / 700 uppercase labels and kickers, 16px text, 18px / 500 values and Title Case
  section headings (`.romm-core-heading`, white), in white, steel and one secondary grey (hint). A done status
  (synced, BIOS complete, a good version, Connected) is Core's success green `#6FA37F`, as Forge's "Ready"; crimson
  stays for a problem. Plain `DialogButton`s on screen two (those without a `romm-` class or a fill of their own) are
  gunmetal raised, 9px-cornered, steel, with Core's `short` focus.
- Game Info's feature list (`.romm-gi-feature`) gives every row a line icon (`components/gameInfoIcons.tsx`: platform,
  one player or several, achievements, cloud saves, controller), in Steam's words (Achievements, Cloud Saves, Full
  Controller Support), as Steam's own list has under Core: monochrome strokes drawn for the plugin, 20px, platinum
  `#D6DCE4` at 70%, aligned in one column before the text. The player count agrees with its number ("1 player", "1-4
  players"; `playerCountLabel`).
- The achievement progress bar (`.romm-cheevo-progress-bar`) takes the rest of the "You've unlocked" line, as Steam's: a
  raised gunmetal track with a fill in Core's crimson (the focus bar's `#E0314A`). On black the track had been black, so
  the bar did not show. The latest unlock's card and the next unlocked badges share one row (`.romm-cheevo-latest-row`).
- Community's own Walkthrough & Guides pane (`GUIDES` in `utils/corePageStyles.ts`) takes the measures of Core's pane on
  Steam's Community tab: the strip (`.romm-walkthrough-strip`) on a 9 % crimson tint with a 24 % crimson 1px border,
  6px corners, a crimson caps kicker, the 18px game name and a 13px grey line; its Start / Resume Walkthrough button is a
  primary (gunmetal `#23282E` at rest, crimson and the white short line focused), 42px tall. The pills
  (`.romm-guide-pill`) sit on a 6 % white track, 34px, fully rounded; the chosen one has white text and the short line,
  a focused one the `short` form. The rows (`.romm-guide-row`) stand on the starfield over a 7 % white hairline, the
  source right-aligned in 13px grey; focused, the `row` form.
- Your stuff's cloud saves row (`.romm-cloud-row`) is a wide text row: "Automatic cloud sync", when, the state in its
  tone colour, and a hint-grey "Details" at the far end; focused it takes the `row` form.

A class map Steam renames leaves its rule out; the rest still applies.

### Focus

The page draws focus with Core's one focus standard (Core 3.4.10, `coreFocus.ts`; CORE-UI.md "One focus standard"), read
from `core.gameView.style.focus` when Core publishes it and from the same values otherwise (`utils/coreFocus.ts`:
`DEFAULT_FOCUS`, `focusStyle` checks each colour as `#rrggbb` and each measure within 0..64px):

| Form    | Look                                                                                             | On the ROM page                                                                  |
| ------- | ------------------------------------------------------------------------------------------------ | -------------------------------------------------------------------------------- |
| `row`   | grey `#4B545D` fill, a 3px crimson `#E0314A` bar 6px inside the left edge, 8px clear of the ends | panels (`.romm-panel-section`), cards (`.romm-core-card`), the cloud saves row   |
|         |                                                                                                  | (`.romm-cloud-row`), anything else focused                                       |
| `short` | the same fill, a 28 x 3px crimson line, centred, 4px above the bottom, inside the box            | plain buttons (Game Info's row), the slot setup's buttons, play bar icons and    |
|         |                                                                                                  | pickers, tabs, Community's cards (`.romm-community-card`),                       |
|         |                                                                                                  | the [play slot](#the-play-slot)'s parts (drawn by `::after`, above its fill),    |
|         |                                                                                                  | the stop X (`.romm-play-stop`), the Mods tab's Browse mods                       |
| primary | at rest gunmetal `#23282E`, white; focused `#E0314A` and a white 28 x 3px line, 4px up           | Play, Install (`.romm-native-play`, `.romm-native-install`, and the Deck-look    |
|         |                                                                                                  | `.romm-btn-play`, `.romm-btn-download-idle`), Resume (`.romm-play-slot-primary`) |
| `tile`  | a 2px black gap, then a 3px crimson ring following the corner                                    | achievement badges (`.romm-cheevo-icon`)                                         |

The primary form (owner decision for Core's plugins, 0.34.4) is `primaryButtonCss` in `utils/coreFocus.ts`. Its white
line is a solid `::after` (`PRIMARY_LINE`), not background layers: no gradient, no ring. Core UI paints Steam's
`PlayButton` class, which Play and Install carry, crimson at rest and hides its `::after` (Core's `coreUiStyles.ts`,
rule "game-actions", selectors under `html[data-core-ui]`), so the primary rules carry two id-weight no-ops
(`PRIMARY_BOOST`) to win without depending on stylesheet order. The focused fill is Core's crimson `#E0314A`, which is
also the plugin's own `core.crimson` since 0.34.15 (Core's plugin kit, `colors.crimson`).

A plain button on screen two (Steam's `DialogButton` with no fill of its own) takes the raised gunmetal and the short
line. The rule leaves the plugin's own buttons alone by naming their classes (`OWN_BUTTON_CLASSES` in
`utils/corePageStyles.ts`, `:not(.a, .b)`, one class of specificity), not by matching `romm-` inside the class
attribute: Core's plugin kit allows no class-substring selector in an injected sheet. A test fails when a DialogButton
under `src/components/` carries a `romm-` class the list does not name ([Core's plugin kit](plugin-kit.md)).

Core 3.4.15 (queue items 10, 12, 23): a left bar only for wide, text-led rows; everything compact takes the short line
underneath, inside its box. Core's long `under` line (10px clear of the corners) is kept in `utils/coreFocus.ts` for
Core's values but no longer used on this page.

The bar and the line are background layers (round caps and a bar), never an inset box-shadow, which bent into a crescent
at a rounded corner. No form lifts, glows or draws an outline ring. On a tab the line is the open-tab marker itself, so
a focused open tab shows one line. Anything focused on screen two without a rule of its own takes `row` through a
zero-specificity fallback (`:where(.romm-core-page) .gpfocus`), so the older outline ring of the Deck look never shows
there.

### Stars

Core UI's design rule is that a black surface gets the Core Starfield. Core UI (3.3.7 and later) lists `.romm-core-page`
as a host from another plugin ("collector-rom-page", CORE-UI.md "Hosts from other plugins"): while Core UI is on, it
sets `data-core-ui-host="1"` on the element and puts its animated canvas first inside it, covering the part on screen.
Two things on this side keep that contract: the Core page is screen two only, so it holds no art and the stars never
reach the hero; and it keeps a painted, non-transparent `background-color`, which is how Core tells the plugin still
draws the page (a transparent page is treated as left behind). Everywhere else (Core UI on but not attached, for example
an older Core or a page Core marks `nested`, or no Core UI at all) the page draws Core's own starfield itself:
`src/utils/coreStarfield.ts` is a verbatim copy of Core's generator (only its first lines differ;
`src/utils/coreStarfield.test.ts` compares the body with Core's when Core's repository is beside this one), and
`components/CoreStars.tsx` draws it on a canvas (`.romm-core-stars`) at `devicePixelRatio`: the backing store is in
device pixels and the field draws in CSS pixels through the scale, so the stars keep Core's count and size and stay
sharp on a TV. Core's own `CoreStars.tsx` sizes its canvas in CSS pixels. The canvas is hidden only while Core's own
canvas in the page is live (`.romm-core-page > canvas[data-core-ui-stars][data-core-ui-live] ~ .romm-core-stars`: Core
inserts its canvas first and sets `data-core-ui-live` only while the surface is on screen with a size, hiding a canvas
without it), never on the host mark alone. Since 0.34.11: Core's 3.4.24 tour found a host marked
`data-core-ui-host="1"` with no Core stars drawn (Assemble's frame), and a rule keyed on the mark would leave the page
plain black. The plugin's canvas carries `data-core-stars`, the mark Core's UI Tour counts as stars. It draws nothing
while hidden or off screen (an `IntersectionObserver` holds it still, checking twice a second), at most
`STARFIELD_FPS` frames a second, and holds still while a game runs, while the page is hidden and under
`prefers-reduced-motion`, as Core's does. It replaced a tiled SVG star image that drifted by CSS animation.

## Rules kept

- **ROM identity.** The play bar renders from the play section's `useGameDetail` state; the Overview cards and the
  activity feed render from the panel's state (`saveSyncEnabled`, `saveStatus`, `conflicts`) and the achievements
  digest, and read nothing themselves (the cloud saves row too). The two new reads that cross an `await` are bound by
  construction: `AchievementsTab` (its key is the ROM) and `CommunityPane` (keyed `community-<romId>`, its
  RetroAchievements links local to it), so a version switch remounts them. Card, tab and bumper presses only set
  `activeTab` (and `propertiesOpen`). Moving the saves into Properties moved their call site, not their binding:
  `savesBody` still writes through the `RomBinding` it is handed.
- **Every action stays reachable.** The cog's menu holds what the separate RomM Actions and Steam Properties buttons
  held, Uninstall included (the chevron beside Play is gone), and the emulator picker the chip held; the cloud saves row
  and **Properties…** reach the save details; the cover is in Your stuff, the description in Game Info, the ROM file,
  emulator, BIOS, save slots and updates in Properties, the full achievements list one press away (View all), the
  RetroAchievements achievement guide in Your stuff's Notes (Community keeps the game page only).
- **Controller.** The play bar, tab row, card grid and panes are `Focusable` rows and columns; cards and badges are
  `DialogButton`s, so A opens their tab or the achievement's menu; LB / RB switch tabs.
