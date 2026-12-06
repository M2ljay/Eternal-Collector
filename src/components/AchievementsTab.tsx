/**
 * AchievementsTab — the RetroAchievements pane of the RomM game detail panel.
 *
 * Owns the whole lane: the lazy list + progress load, its load-once gate, the
 * rendered badge rows, and the game's journal — the goals the user pinned and
 * their notes (views "Goals" and "Notes"). Nothing about it reaches the panel,
 * which knows only the `ra_id` that decides whether the tab exists at all.
 *
 * The journal is local (SQLite), so it loads even when RomM is offline; the list
 * and progress come from RomM. Goals RomM shows unlocked are relayed to the
 * backend once, so the QAM goals list ticks them off too.
 *
 * Stays mounted while another tab is showing (rendering nothing) so a loaded
 * list survives a tab switch instead of re-fetching on every visit.
 *
 * CSS classes prefixed with `romm-cheevo-` are injected separately by
 * styleInjector.
 */

import { useState, useEffect, useRef, useMemo, FC, Fragment, type ReactElement } from "react";
import { DialogButton, showModal } from "@decky/ui";
import {
  getAchievements,
  getAchievementProgress,
  getAchievementJournal,
  getAchievementGameLinks,
  pinAchievementGoal,
  unpinAchievementGoal,
  saveAchievementNotes,
  recordAchievementGoalUnlocks,
  debugLog,
} from "../api/backend";
import type {
  Achievement,
  AchievementJournal,
  AchievementJournalAnswer,
  AchievementProgress,
  EarnedAchievement,
} from "../types";
import { getEventTarget } from "../utils/events";
import { unlocksByAchievementId, unlocksToRecord, isGoalDone } from "../utils/achievementJournal";
import { core } from "../theme/coreTokens";
import { AchievementViewBar, type AchievementView } from "./achievements/AchievementViewBar";
import { GoalsView } from "./achievements/GoalsView";
import { NotesView } from "./achievements/NotesView";
import { NotesModal } from "./achievements/NotesModal";
import { showAchievementMenu } from "./achievements/achievementMenus";
import { scrollFocusedToCenter } from "../utils/scrollHelpers";
import {
  beginServerLoad,
  reportServerReachable,
  setServerRetryProgress,
  settleServerLoad,
  useRommConnectionState,
} from "../utils/connectionState";
import { ConnectingIndicator } from "./saves/ConnectingIndicator";
import { detach } from "../utils/detach";
import { pluralize } from "../utils/pluralize";

interface AchievementsTabProps {
  romId: number;
  /** The ROM's RetroAchievements game id — without one there is nothing to load. */
  raId: number | null;
  /** Loads on the first activation and renders only while active. */
  isActive: boolean;
  /** Activity's summary (drawn by `renderSummary`), or Your stuff's section. */
  placement?: "summary" | "full";
  /** Draws Activity's part from the digest (null without RetroAchievements or while loading). */
  renderSummary?: (digest: AchievementDigest | null) => ReactElement | null;
}

/** "2025-02-14 15:45:38" -> "2025-02-14 15:45" */
function formatCheevoDate(dateStr: string): string {
  return dateStr.replace(/:\d{2}$/, "");
}

/** Deterministic sparkle positions for a hardcore badge, seeded per achievement
 *  so the same badge always sparkles the same way across re-renders. */
function makeHcSparkles(seed: number) {
  const rng = (i: number) => {
    const x = Math.sin(seed * 9301 + i * 4973) * 49297;
    return x - Math.floor(x);
  };
  return Array.from({ length: 4 }, (_, i) => ({
    top: `${Math.round(rng(i * 3) * 100)}%`,
    left: `${Math.round(rng(i * 3 + 1) * 100)}%`,
    dur: 2.2 + rng(i * 3 + 2) * 1.8, // 2.2–4.0s
    delay: rng(i * 7 + 5) * 2, // 0–2.0s
  }));
}

/** What a row needs to know about goals: whether it is one, and what A on it does. */
interface RowGoalActions {
  goalIds: Set<number>;
  onActivate: (a: Achievement, target: EventTarget | undefined) => void;
}

/** Render one achievement row — badge, title/description/rarity, earned dates,
 *  points. Earned state (and with it the hardcore treatment) comes from
 *  `earnedMap`, keyed by badge_id. A pinned goal carries a crimson "Goal" chip. */
function renderCheevoRow(a: Achievement, earnedMap: Map<string, EarnedAchievement>, goals: RowGoalActions) {
  const earnedData = earnedMap.get(a.badge_id);
  const isEarned = !!earnedData;
  const isHardcore = !!earnedData?.date_hardcore;

  const rowClasses = ["romm-cheevo-row", isEarned ? "romm-cheevo-row-earned" : ""].filter(Boolean).join(" ");

  const imgClasses = ["romm-cheevo-badge-img", isHardcore ? "romm-cheevo-badge-img-hc" : ""].filter(Boolean).join(" ");

  // Date column for earned achievements — show both normal and HC dates
  const dateChildren: ReactElement[] = [];
  if (earnedData?.date) {
    dateChildren.push(
      <span key="date" className="romm-cheevo-date">
        {formatCheevoDate(earnedData.date)}
      </span>,
    );
  }
  if (isHardcore && earnedData.date_hardcore) {
    dateChildren.push(
      <span key="hc-row" style={{ display: "inline-flex", alignItems: "center", gap: "4px" }}>
        <span className="romm-cheevo-hc-badge">HC</span>
        <span className="romm-cheevo-date">{formatCheevoDate(earnedData.date_hardcore)}</span>
      </span>,
    );
  }

  // Badge image — wrapped with sparkle container for HC achievements
  const imgEl = (
    <img
      alt=""
      className={imgClasses}
      src={isEarned ? a.badge_url : a.badge_url_lock || a.badge_url}
      style={isEarned ? {} : { filter: "grayscale(0.7) opacity(0.6)" }}
    />
  );

  const badgeElement = isHardcore ? (
    <div className="romm-cheevo-img-wrap">
      {imgEl}
      <span className="romm-cheevo-img-sparkles">
        {makeHcSparkles(a.ra_id).map((sp) => {
          // Hoisted and annotated, not inlined into `style={{...}}`: an inline
          // literal is excess-property checked against React's own
          // CSSProperties, which rejects the `--*` keys outright.
          const sparkleStyle: CSSPropertiesWithVars = {
            "--romm-sparkle-top": sp.top,
            "--romm-sparkle-left": sp.left,
            "--romm-sparkle-delay": `${sp.delay.toFixed(1)}s`,
            "--romm-sparkle-dur": `${sp.dur.toFixed(1)}s`,
          };
          return (
            <span key={`hc-sp-${sp.top}-${sp.left}`} className="romm-cheevo-img-sparkle-dot" style={sparkleStyle} />
          );
        })}
      </span>
    </div>
  ) : (
    imgEl
  );

  return (
    <DialogButton
      key={`cheevo-${a.ra_id}`}
      className={rowClasses}
      noFocusRing={false}
      onFocus={scrollFocusedToCenter}
      onClick={(e: MouseEvent) => goals.onActivate(a, getEventTarget(e))}
      style={{
        background: "transparent",
        border: "none",
        padding: 0,
        textAlign: "left" as const,
        cursor: "pointer",
        display: "flex",
        alignItems: "center",
        gap: "12px",
      }}
    >
      {badgeElement}
      <div className="romm-cheevo-details">
        <div className="romm-cheevo-title">
          {a.title}
          {goals.goalIds.has(a.ra_id) ? (
            <span
              data-testid={`goal-chip-${a.ra_id}`}
              style={{
                marginLeft: "8px",
                fontSize: "10px",
                fontWeight: 700,
                letterSpacing: "0.04em",
                color: core.crimsonText,
                border: `1px solid ${core.crimson}`,
                borderRadius: "3px",
                padding: "0 4px",
                verticalAlign: "middle",
              }}
            >
              GOAL
            </span>
          ) : null}
        </div>
        <div className="romm-cheevo-desc">{a.description}</div>
        {a.num_awarded > 0 ? (
          <div className="romm-cheevo-rarity">{`${pluralize(a.num_awarded, "player")} ${a.num_awarded === 1 ? "has" : "have"} this achievement`}</div>
        ) : null}
      </div>
      {dateChildren.length > 0 ? <div className="romm-cheevo-dates">{dateChildren}</div> : null}
      <div className={`romm-cheevo-points ${isEarned ? "" : "romm-cheevo-points-locked"}`}>{`${a.points} pts`}</div>
    </DialogButton>
  );
}

/** Earned data by badge id (the id in `earned_achievements` is the badge id). */
function earnedByBadge(progress: AchievementProgress | null): Map<string, EarnedAchievement> {
  const earnedMap = new Map<string, EarnedAchievement>();
  for (const ea of progress?.earned_achievements ?? []) {
    earnedMap.set(ea.id, ea);
  }
  return earnedMap;
}

/** The strip at the top of the achievements panel, as on Steam's: the count, then the progress bar. */
function renderProgressStrip(achievements: Achievement[], progress: AchievementProgress | null): ReactElement {
  const earned = progress?.earned ?? 0;
  const total = progress?.total ?? achievements.length;
  const pct = total > 0 ? (earned / total) * 100 : 0;
  return (
    <div key="summary" className="romm-cheevo-summary romm-core-panel-strip">
      <span className="romm-cheevo-summary-text">
        {`You've unlocked ${earned}/${total} `}
        <span className="romm-cheevo-summary-sub">{`(${total > 0 ? Math.round(pct) : 0}%)`}</span>
      </span>
      {progress?.earned_hardcore ? (
        <span className="romm-cheevo-summary-sub">{`${progress.earned_hardcore} hardcore`}</span>
      ) : null}
      <div key="progress-bar" className="romm-cheevo-progress-bar">
        <div className="romm-cheevo-progress-fill" style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

/** How many rows the Your stuff list shows before "View all". */
export const ACHIEVEMENT_ROWS_FOLDED = 10;
/** How many of the latest unlocks Activity's summary shows. */
export const ACHIEVEMENT_SUMMARY_UNLOCKS = 3;

/** The list body: the earned and locked rows — earned first, each group in
 *  display order — folded to `limit` rows with a "View all" button when given. */
function renderCheevoList(
  achievements: Achievement[],
  progress: AchievementProgress | null,
  goals: RowGoalActions,
  limit: number | null,
  onShowAll: () => void,
): ReactElement {
  const earnedMap = earnedByBadge(progress);

  // Sort: earned first, then by display_order
  const sorted = [...achievements].sort((a, b) => {
    const aEarned = earnedMap.has(a.badge_id) ? 0 : 1;
    const bEarned = earnedMap.has(b.badge_id) ? 0 : 1;
    if (aEarned !== bEarned) return aEarned - bEarned;
    return (a.display_order || 0) - (b.display_order || 0);
  });

  const shown = limit === null ? sorted : sorted.slice(0, limit);
  const earnedList = shown.filter((a) => earnedMap.has(a.badge_id));
  const lockedList = shown.filter((a) => !earnedMap.has(a.badge_id));
  const earnedCount = sorted.filter((a) => earnedMap.has(a.badge_id)).length;
  const lockedCount = sorted.length - earnedCount;

  const cheevoChildren: ReactElement[] = [];

  if (earnedList.length > 0) {
    cheevoChildren.push(
      <div key="earned-title" className="romm-cheevo-section-title">{`Earned (${earnedCount})`}</div>,
    );
    earnedList.forEach((a) => cheevoChildren.push(renderCheevoRow(a, earnedMap, goals)));
  }

  if (lockedList.length > 0) {
    cheevoChildren.push(
      <div key="locked-title" className="romm-cheevo-section-title">{`Locked (${lockedCount})`}</div>,
    );
    lockedList.forEach((a) => cheevoChildren.push(renderCheevoRow(a, earnedMap, goals)));
  }

  if (shown.length < sorted.length) {
    cheevoChildren.push(
      <DialogButton key="view-all" style={{ width: "auto", alignSelf: "flex-start" }} onClick={onShowAll}>
        {`View all ${sorted.length} achievements`}
      </DialogButton>,
    );
  }

  // Not wrapped in a section() — that would make the whole list ONE giant
  // focusable element. The individual rows are DialogButtons instead, which is
  // what gives the pane focus-driven scrolling.
  return <div className="romm-cheevo-list">{cheevoChildren}</div>;
}

/** What Activity's feed shows of the achievements: the count and the latest unlocks, newest first. */
export interface AchievementDigest {
  earned: number;
  total: number;
  latest: { id: number; title: string; date: string; hardcore: boolean }[];
}

export function achievementDigest(
  achievements: Achievement[],
  progress: AchievementProgress | null,
): AchievementDigest {
  const earnedMap = earnedByBadge(progress);
  const latest = achievements
    .filter((a) => earnedMap.has(a.badge_id))
    .map((a) => ({ a, e: earnedMap.get(a.badge_id) }))
    .sort((x, y) => (y.e?.date ?? "").localeCompare(x.e?.date ?? ""))
    .slice(0, ACHIEVEMENT_SUMMARY_UNLOCKS)
    .map(({ a, e }) => ({ id: a.ra_id, title: a.title, date: e?.date ?? "", hardcore: !!e?.date_hardcore }));
  return { earned: progress?.earned ?? 0, total: progress?.total ?? achievements.length, latest };
}

/** How many badges a folded icon row shows (Steam's Your stuff shows one row). */
export const ACHIEVEMENT_ICONS_FOLDED = 12;

/** One badge tile, focusable like Steam's; A opens the achievement's menu. */
function renderCheevoIcon(a: Achievement, earned: boolean, goals: RowGoalActions): ReactElement {
  return (
    <DialogButton
      key={`icon-${a.ra_id}`}
      className="romm-cheevo-icon"
      aria-label={a.title}
      onFocus={scrollFocusedToCenter}
      onClick={(e: MouseEvent) => goals.onActivate(a, getEventTarget(e))}
      style={{ background: "transparent", padding: 0, minWidth: 0, width: "auto" }}
    >
      <img alt="" src={earned ? a.badge_url : a.badge_url_lock || a.badge_url} />
    </DialogButton>
  );
}

/** How many other unlocks sit beside the latest unlock's card, as Steam's row has them. */
export const ACHIEVEMENT_ICONS_BESIDE_LATEST = 6;

/**
 * Your stuff's achievements, laid out as Steam's: the latest unlock as a card
 * with the next unlocks as badges beside it, then the locked ones as a row of
 * badges, then "View all" for the whole list of rows.
 */
function renderSteamAchievements(
  achievements: Achievement[],
  progress: AchievementProgress | null,
  goals: RowGoalActions,
  onShowAll: () => void,
): ReactElement {
  const earnedMap = earnedByBadge(progress);
  const byDate = (x: Achievement, y: Achievement) =>
    (earnedMap.get(y.badge_id)?.date ?? "").localeCompare(earnedMap.get(x.badge_id)?.date ?? "");
  const order = (x: Achievement, y: Achievement) => (x.display_order || 0) - (y.display_order || 0);
  const earned = achievements.filter((a) => earnedMap.has(a.badge_id)).sort(byDate);
  const locked = achievements.filter((a) => !earnedMap.has(a.badge_id)).sort(order);
  const [latest, ...otherEarned] = earned;
  const children: ReactElement[] = [];
  if (latest)
    children.push(
      <div key="latest-row" className="romm-cheevo-latest-row">
        <div className="romm-cheevo-latest">{renderCheevoRow(latest, earnedMap, goals)}</div>
        {otherEarned.length > 0 ? (
          <div className="romm-cheevo-icons">
            {otherEarned.slice(0, ACHIEVEMENT_ICONS_BESIDE_LATEST).map((a) => renderCheevoIcon(a, true, goals))}
          </div>
        ) : null}
      </div>,
    );
  if (locked.length > 0) {
    children.push(
      <div key="locked-title" className="romm-cheevo-section-title">
        Locked achievements
      </div>,
      <div key="locked-icons" className="romm-cheevo-icons">
        {locked.slice(0, ACHIEVEMENT_ICONS_FOLDED).map((a) => renderCheevoIcon(a, false, goals))}
      </div>,
    );
  }
  children.push(
    <DialogButton key="view-all" style={{ width: "auto", alignSelf: "flex-start" }} onClick={onShowAll}>
      {`View all ${achievements.length} achievements`}
    </DialogButton>,
  );
  return <div className="romm-cheevo-list">{children}</div>;
}

/** A Steam-style section: the heading, then one square panel. */
function cheevoSection(...children: (ReactElement | null)[]): ReactElement {
  return (
    <div className="romm-core-section romm-cheevo-section" data-romm="true">
      <div className="romm-core-heading">Achievements</div>
      <div className="romm-core-panel">
        {children.map((child, i) => (child ? <Fragment key={i}>{child}</Fragment> : null))}
      </div>
    </div>
  );
}

export const AchievementsTab: FC<AchievementsTabProps> = ({
  romId,
  raId,
  isActive,
  placement = "full",
  renderSummary,
}) => {
  const [showAll, setShowAll] = useState(false);
  const isOffline = useRommConnectionState() === "offline";
  const [achievements, setAchievements] = useState<Achievement[]>([]);
  const [progress, setProgress] = useState<AchievementProgress | null>(null);
  const [loading, setLoading] = useState(false);
  const loadedRef = useRef(false);
  const [journal, setJournal] = useState<AchievementJournal | null>(null);
  const [journalError, setJournalError] = useState<string | null>(null);
  const [view, setView] = useState<AchievementView>("all");
  const [guideUrl, setGuideUrl] = useState<string | null>(null);
  const journalLoadedRef = useRef(false);
  const linksRequestedRef = useRef(false);
  const relayedRef = useRef<AchievementJournal | null>(null);

  // Lazy-load on first activation. Mirrors the panel's saves-slot load's offline
  // handling (#1345 F1): a known-offline fast path (no ladder hang), a
  // reachability feed, auto-reload on reconnect, and a mid-flight-teardown guard
  // so a store flip can't wedge the spinner.
  useEffect(() => {
    if (!isActive || !raId) return;
    if (loadedRef.current) return;

    // Known-offline fast path: the server fetch runs the retry ladder, so on a
    // known-unreachable server it would hang "Loading achievements…" for tens of
    // seconds. Skip it — the render shows a short degraded line while any
    // last-known list stays visible. The ref stays false, so a flip back to
    // connected re-runs this effect (isOffline dep) and loads.
    if (isOffline) return;
    loadedRef.current = true;

    const load = beginServerLoad();
    let cancelled = false;
    let settled = false;

    async function loadAchievements() {
      // Drop stale retry progress from a prior load so the ConnectingIndicator
      // starts at a plain "Loading achievements…" (#1345).
      setServerRetryProgress(null);
      setLoading(true);
      try {
        const [listResult, progressResult] = await Promise.all([getAchievements(romId), getAchievementProgress(romId)]);
        if (cancelled) return;
        settled = true;
        // Conservative reachability feed (#1345): report offline only on a
        // genuine unreachable verdict from either call. Treat a resolved
        // non-stale success as a connected signal — this can be cache-served
        // (get_achievements / get_achievement_progress answer from a warm cache
        // without touching the server), so it is not a hard reachability proof,
        // but that is acceptable: the 30s heartbeat is the reachability authority
        // and self-corrects a wrong "connected". A "no_ra_username" config gap and
        // a stale-cache fallback are neither verdict — leave the store untouched.
        const unreachable =
          listResult.reason === "server_unreachable" || progressResult.reason === "server_unreachable";
        if (unreachable) {
          reportServerReachable(false);
          // Mirror the slot lane's failure reset: release the gate so a reconnect
          // (or a later re-activation) retries instead of caching the failure.
          loadedRef.current = false;
        } else if ((listResult.success && !listResult.stale) || (progressResult.success && !progressResult.stale)) {
          reportServerReachable(true);
        }
        // Keep the last-known values on a failed load — never clobber an
        // already-shown list / progress count to empty on a transient blip.
        if (listResult.success) setAchievements(listResult.achievements);
        if (progressResult.success) setProgress(progressResult);
        setLoading(false);
      } catch (e) {
        detach(debugLog(`Failed to load achievements: ${e}`));
        if (!cancelled) {
          settled = true;
          loadedRef.current = false;
          setLoading(false);
        }
      } finally {
        settleServerLoad(load);
      }
    }

    detach(loadAchievements());
    return () => {
      cancelled = true;
      // Torn down mid-flight (e.g. a concurrent call flipped the store offline) —
      // release the gate and drop the spinner so the re-run / reconnect isn't
      // wedged behind a stuck loading flag (#1345 F1, mirrors the slots lane).
      if (!settled) {
        loadedRef.current = false;
        setLoading(false);
      }
    };
  }, [isActive, raId, romId, isOffline]);

  // The journal is local, so it loads on first activation even when RomM is
  // offline — goals and notes stay usable without the server.
  useEffect(() => {
    if (!isActive || !raId || journalLoadedRef.current) return;
    journalLoadedRef.current = true;
    let cancelled = false;
    const load = async () => {
      try {
        const answer = await getAchievementJournal(romId);
        if (cancelled) return;
        if (answer.success) setJournal(answer);
        else setJournalError(answer.message);
      } catch (e) {
        detach(debugLog(`Failed to load achievement journal: ${e}`));
        if (!cancelled) {
          journalLoadedRef.current = false;
          setJournalError("Goals and notes could not be loaded.");
        }
      }
    };
    detach(load());
    return () => {
      cancelled = true;
    };
  }, [isActive, raId, romId]);

  const seen = useMemo(() => unlocksByAchievementId(achievements, progress), [achievements, progress]);

  // Relay goals RomM shows unlocked but the journal has not recorded, once per
  // journal answer, so the QAM goals list ticks them off without the Web API.
  useEffect(() => {
    if (!journal) return;
    const unlocks = unlocksToRecord(journal.goals, seen);
    if (unlocks.length === 0 || relayedRef.current === journal) return;
    relayedRef.current = journal;
    const relay = async () => {
      try {
        const answer = await recordAchievementGoalUnlocks(romId, unlocks);
        if (!answer.success || answer.changed === 0) return;
        const fresh = await getAchievementJournal(romId);
        if (fresh.success) setJournal(fresh);
      } catch (e) {
        detach(debugLog(`Failed to record goal unlocks: ${e}`));
      }
    };
    detach(relay());
  }, [journal, seen, romId]);

  // Links (the game page and, with the Web API key, its guide) load the first
  // time the Notes view opens.
  useEffect(() => {
    if (view !== "notes" || linksRequestedRef.current) return;
    linksRequestedRef.current = true;
    const load = async () => {
      try {
        const answer = await getAchievementGameLinks(romId);
        if (answer.success) setGuideUrl(answer.guide_url);
      } catch (e) {
        detach(debugLog(`Failed to load achievement links: ${e}`));
      }
    };
    detach(load());
  }, [view, romId]);

  const applyJournalAnswer = (answer: AchievementJournalAnswer, failure: string): string | null => {
    if (answer.success) {
      setJournal(answer);
      setJournalError(null);
      return null;
    }
    const message = answer.message || failure;
    setJournalError(message);
    return message;
  };

  const pin = (a: Achievement) => {
    const run = async () => {
      try {
        const answer = await pinAchievementGoal(romId, {
          achievement_id: a.ra_id,
          title: a.title,
          description: a.description,
          points: a.points,
        });
        applyJournalAnswer(answer, "The goal could not be pinned.");
      } catch (e) {
        detach(debugLog(`Failed to pin goal: ${e}`));
        setJournalError("The goal could not be pinned.");
      }
    };
    detach(run());
  };

  const unpin = (achievementId: number) => {
    const run = async () => {
      try {
        applyJournalAnswer(await unpinAchievementGoal(romId, achievementId), "The goal could not be removed.");
      } catch (e) {
        detach(debugLog(`Failed to remove goal: ${e}`));
        setJournalError("The goal could not be removed.");
      }
    };
    detach(run());
  };

  const editNotes = () => {
    if (!journal) return;
    showModal(
      <NotesModal
        gameTitle={journal.game_title}
        initial={journal.notes}
        onSave={async (text) => applyJournalAnswer(await saveAchievementNotes(romId, text), "Saving failed.")}
      />,
    );
  };

  if (!isActive) return null;
  if (placement === "summary") {
    const ready = !!raId && !loading && achievements.length > 0;
    return renderSummary ? renderSummary(ready ? achievementDigest(achievements, progress) : null) : null;
  }
  if (!raId) return null;

  const goalIds = new Set((journal?.goals ?? []).map((g) => g.achievement_id));
  const rowActions: RowGoalActions = {
    goalIds,
    onActivate: (a, target) =>
      showAchievementMenu(
        {
          achievementId: a.ra_id,
          title: a.title,
          isGoal: goalIds.has(a.ra_id),
          ...(journal ? { onPin: () => pin(a), onUnpin: () => unpin(a.ra_id) } : {}),
        },
        target,
      ),
  };

  const goals = journal?.goals ?? [];
  const bar = journal ? (
    <AchievementViewBar
      view={view}
      goalCount={goals.length}
      doneCount={goals.filter((g) => isGoalDone(g, seen)).length}
      hasNotes={!!journal.notes}
      onSelect={setView}
    />
  ) : null;
  const errorLine = journalError ? (
    <div data-testid="journal-error" style={{ fontSize: "12px", color: core.crimsonText, marginBottom: "8px" }}>
      {journalError}
    </div>
  ) : null;

  let body: ReactElement;
  if (loading) {
    // The load pays the backend retry ladder — surface the shared
    // ConnectingIndicator (with live "(attempt N/M)" progress) instead of
    // frozen "Loading…" text (#1345).
    body = <ConnectingIndicator label="Loading achievements" />;
  } else if (achievements.length === 0) {
    // No cached list to fall back on. When the server is known-offline this is
    // the degraded state for the fast path (no ladder hang); otherwise it's the
    // genuine "this game has none" case (#1345).
    body = (
      <div className="romm-panel-muted">
        {isOffline ? "RomM offline — achievements unavailable." : "No achievements found for this game"}
      </div>
    );
  } else if (showAll) {
    body = renderCheevoList(achievements, progress, rowActions, null, () => setShowAll(true));
  } else {
    body = renderSteamAchievements(achievements, progress, rowActions, () => setShowAll(true));
  }
  const strip = achievements.length > 0 ? renderProgressStrip(achievements, progress) : null;

  if (journal && view === "goals") {
    return cheevoSection(strip, bar, errorLine, <GoalsView key="goals" goals={goals} seen={seen} onUnpin={unpin} />);
  }
  if (journal && view === "notes") {
    return cheevoSection(
      strip,
      bar,
      errorLine,
      <NotesView
        key="notes"
        notes={journal.notes}
        notesUpdatedAt={journal.notes_updated_at}
        gameUrl={journal.game_url ?? null}
        guideUrl={guideUrl}
        webApiConfigured={journal.web_api_configured ?? false}
        onEdit={editNotes}
      />,
    );
  }
  return cheevoSection(strip, bar, errorLine, body);
};
