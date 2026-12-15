/**
 * The Collector's own Mods tab on the Windows ROM page (Core 3.4.23 queue, item AC4), drawn when no other plugin
 * (Forge) registered a Mods tab: the same order as Core's Steam Mods tab. First the installed-mods count and the
 * actions (Browse mods, which opens the Mods panel where mods are installed, removed and their setting turned on),
 * then Option B rows straight on the starfield: each target's installed entries, and each built-in-toggle target's
 * codes and patches with Steam's toggle, which Core paints as its pill.
 *
 * Nothing here writes on its own: a toggle is the same `set_mod_builtin` edit the Mods panel makes (backup first,
 * refused while the emulator runs), re-read after every switch; everything else opens the Mods panel, which confirms
 * before any write. No path or emulator folder is shown on the tab.
 */

import { FC, useCallback, useEffect, useState } from "react";
import { DialogButton, Focusable } from "@decky/ui";
import { KitStyle, KitToggleField } from "./KitParts";
import { getGameMods, listModBuiltins, logError, setModBuiltin } from "../api/backend";
import { detach } from "../utils/detach";
import { pluralize } from "../utils/pluralize";
import { showToast } from "../utils/toast";
import type { GameModsAnswer, ModBuiltinsAnswer, ModBuiltinEntry, ModTarget } from "../types";
import { entrySummary, showModsModal } from "./ModsModal";

/** The installed entries the count and the rows show: every target's but a built-in-toggle target's. */
export function installedEntryCount(answer: GameModsAnswer | null): number {
  if (!answer?.success) return 0;
  return answer.targets.filter((t) => t.kind !== "builtinToggle").reduce((n, t) => n + t.installed.length, 0);
}

const ToggleRows: FC<{ romId: number; target: ModTarget }> = ({ romId, target }) => {
  const [answer, setAnswer] = useState<ModBuiltinsAnswer | null>(null);
  const [failed, setFailed] = useState(false);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setAnswer(await listModBuiltins(romId, target.target_id));
      setFailed(false);
    } catch (e) {
      logError(`listModBuiltins failed: ${String(e)}`);
      setFailed(true);
    }
  }, [romId, target.target_id]);

  useEffect(() => {
    let cancelled = false;
    listModBuiltins(romId, target.target_id).then(
      (result) => {
        if (!cancelled) setAnswer(result);
      },
      (e: unknown) => {
        logError(`listModBuiltins failed: ${String(e)}`);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [romId, target.target_id]);

  const toggle = async (entry: ModBuiltinEntry, enabled: boolean) => {
    if (busy) return;
    setBusy(true);
    try {
      const result = await setModBuiltin(romId, target.target_id, entry.entry_id, enabled);
      if (!result.success) showToast(result.message || "Couldn't change it.");
      await load();
    } catch (e) {
      logError(`setModBuiltin failed: ${String(e)}`);
      showToast("Couldn't change it.");
    } finally {
      setBusy(false);
    }
  };

  if (failed) return <div className="romm-core-empty">Couldn&apos;t read the list.</div>;
  if (!answer) return <div className="romm-core-empty">Reading the list…</div>;
  if (!answer.success) return <div className="romm-core-empty">{answer.message}</div>;
  if (answer.entries.length === 0) return <div className="romm-core-empty">None for this game.</div>;
  return (
    <>
      <KitStyle />
      {answer.entries.map((entry) => (
        <div key={entry.entry_id} className="romm-mods-toggle">
          <KitToggleField
            label={entry.name}
            description={entry.description || undefined}
            checked={entry.enabled}
            disabled={busy || !entry.can_toggle}
            onChange={(on: boolean) => detach(toggle(entry, on))}
            bottomSeparator="none"
          />
        </div>
      ))}
    </>
  );
};

export const ModsTab: FC<{ romId: number; gameName: string }> = ({ romId, gameName }) => {
  const [answer, setAnswer] = useState<GameModsAnswer | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getGameMods(romId).then(
      (result) => {
        if (!cancelled) setAnswer(result);
      },
      (e: unknown) => {
        logError(`getGameMods failed: ${String(e)}`);
        if (!cancelled) setFailed(true);
      },
    );
    return () => {
      cancelled = true;
    };
  }, [romId]);

  const browse = () => showModsModal(romId, gameName);
  const count = installedEntryCount(answer);
  const targets = answer?.success ? answer.targets : [];
  const fileTargets = targets.filter((t) => t.kind !== "builtinToggle" && t.installed.length > 0);
  const toggleTargets = targets.filter((t) => t.kind === "builtinToggle");

  return (
    <div className="romm-mods" data-testid="collector-mods-tab">
      <Focusable className="romm-mods-head" flow-children="row">
        <div className="romm-mods-count" data-testid="mods-count">
          {answer?.success ? pluralize(count, "mod") + " installed" : ""}
        </div>
        <DialogButton className="romm-mods-btn" onClick={browse} disabled={!answer?.success}>
          Browse mods
        </DialogButton>
      </Focusable>
      {failed && <div className="romm-core-empty">Couldn&apos;t read this game&apos;s mods.</div>}
      {answer && !answer.success && <div className="romm-core-empty">{answer.message}</div>}
      {answer?.success && targets.length === 0 && <div className="romm-core-empty">This game takes no mods.</div>}
      {fileTargets.map((target) => (
        <section key={target.target_id} className="romm-mods-section">
          <div className="romm-core-label">{target.label}</div>
          {target.installed.map((entry) => (
            <Focusable key={entry.name} className="romm-mods-row" onActivate={browse} onClick={browse}>
              <span className="romm-mods-row-name">{entry.name}</span>
              <span className="romm-mods-row-meta">{entrySummary(entry)}</span>
            </Focusable>
          ))}
        </section>
      ))}
      {toggleTargets.map((target) => (
        <section key={target.target_id} className="romm-mods-section">
          <div className="romm-core-label">{target.label}</div>
          <ToggleRows romId={romId} target={target} />
        </section>
      ))}
    </div>
  );
};
